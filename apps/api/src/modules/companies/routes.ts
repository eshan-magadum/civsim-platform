import { FastifyInstance } from 'fastify';
import { createCompanySchema, updateCompanySchema } from '@civsim/shared';
import {
  getSystemTreasuryAccountId,
  prisma,
  runSerializedTx,
  transferInTx,
} from '@civsim/db';
import { authenticate } from '../../utils/auth';
import { AppError, awardXpInTx } from '../../utils/errors';
import { emitGlobal } from '../../realtime/socket';

const INCORPORATION_FEE_CENTS = 250_000; // $2,500.00

export async function companyRoutes(app: FastifyInstance) {
  app.get('/api/companies', async () => {
    return prisma.company.findMany({
      include: {
        city: { select: { id: true, name: true } },
        owner: { select: { id: true, username: true } },
        stockListing: true,
      },
      orderBy: { createdAt: 'desc' },
    });
  });

  app.get('/api/companies/:id', async (req, reply) => {
    const { id } = req.params as { id: string };
    const company = await prisma.company.findUnique({
      where: { id },
      include: {
        city: true,
        owner: { select: { id: true, username: true } },
        stockListing: true,
      },
    });
    if (!company) return reply.status(404).send({ error: 'Company not found' });

    const treasury = await prisma.ledgerAccount.findUnique({
      where: { id: company.treasuryAccountId },
    });
    return { ...company, treasuryBalanceCents: treasury?.balanceCents ?? 0 };
  });

  app.post('/api/companies', { preHandler: [authenticate] }, async (req, reply) => {
    const flag = await prisma.featureFlag.findUnique({ where: { key: 'company_incorporation' } });
    if (flag && !flag.enabled) {
      return reply.status(503).send({ error: 'Company incorporation is currently disabled' });
    }

    const body = createCompanySchema.parse(req.body);
    const idempotencyKey = req.headers['idempotency-key'] as string | undefined;
    const userId = req.authUser!.sub;
    const treasuryId = await getSystemTreasuryAccountId();

    const created = await runSerializedTx(() =>
      prisma.$transaction(async (tx) => {
        if (idempotencyKey) {
          const existing = await tx.idempotencyRecord.findUnique({ where: { key: idempotencyKey } });
          if (existing) {
            return { replayed: true, data: JSON.parse(existing.responseBody) };
          }
        }

        const dup = await tx.company.findFirst({
          where: { OR: [{ name: body.name }, { symbol: body.symbol }] },
        });
        if (dup) {
          throw new AppError(409, 'Company name or ticker symbol already exists');
        }

        const city = await tx.city.findUnique({ where: { id: body.cityId } });
        if (!city) throw new AppError(404, 'Selected city not found');

        const wallet = await tx.ledgerAccount.findFirst({
          where: { userId, ownerType: 'USER_WALLET' },
        });
        if (!wallet) throw new AppError(404, 'Wallet not found');

        const companyTreasury = await tx.ledgerAccount.create({
          data: {
            ownerType: 'COMPANY_TREASURY',
            label: `${body.symbol} Treasury`,
            balanceCents: 0,
          },
        });

        await transferInTx(tx, {
          fromAccountId: wallet.id,
          toAccountId: treasuryId,
          amountCents: INCORPORATION_FEE_CENTS,
          description: `Incorporation filing fee for ${body.name} (${body.symbol})`,
          referenceType: 'COMPANY_INCORP',
          referenceId: body.symbol,
        });

        // Seed 50% of incorporation fee into the new company's starting working capital from reserve
        await transferInTx(tx, {
          fromAccountId: treasuryId,
          toAccountId: companyTreasury.id,
          amountCents: 100_000,
          description: `Charter working capital grant for ${body.symbol}`,
          referenceType: 'COMPANY_INCORP',
          referenceId: body.symbol,
          allowNegativeSource: true,
        });

        const company = await tx.company.create({
          data: {
            ownerId: userId,
            cityId: city.id,
            name: body.name,
            symbol: body.symbol,
            sector: body.sector,
            description: body.description,
            treasuryAccountId: companyTreasury.id,
            isPublic: body.ipoPublic,
          },
        });

        let stockListing = null;
        if (body.ipoPublic) {
          stockListing = await tx.stockListing.create({
            data: {
              companyId: company.id,
              symbol: body.symbol,
              totalShares: body.totalShares,
              lastPriceCents: body.initialPriceCents,
              prevCloseCents: body.initialPriceCents,
              dayHighCents: body.initialPriceCents,
              dayLowCents: body.initialPriceCents,
            },
          });

          await tx.holding.create({
            data: {
              userId,
              listingId: stockListing.id,
              quantity: body.totalShares,
              lockedQty: 0,
              avgCostCents: body.initialPriceCents,
            },
          });

          const bucketMs = 5 * 60 * 1000;
          const bucketStart = new Date(Math.floor(Date.now() / bucketMs) * bucketMs);
          await tx.candle.create({
            data: {
              listingId: stockListing.id,
              interval: '5m',
              bucketStart,
              openCents: body.initialPriceCents,
              highCents: body.initialPriceCents,
              lowCents: body.initialPriceCents,
              closeCents: body.initialPriceCents,
              volume: 0,
            },
          });
        }

        await awardXpInTx(tx, userId, 150, 'FOUNDER');

        const updatedWallet = await tx.ledgerAccount.findUniqueOrThrow({ where: { id: wallet.id } });
        const payload = {
          company,
          stockListing,
          balanceAfterCents: updatedWallet.balanceCents,
        };

        if (idempotencyKey) {
          await tx.idempotencyRecord.create({
            data: {
              key: idempotencyKey,
              scope: 'company:create',
              responseStatus: 201,
              responseBody: JSON.stringify(payload),
            },
          });
        }

        return { replayed: false, data: payload };
      })
    );

    if (!created.replayed) {
      emitGlobal('market:listingCreated', created.data.stockListing);
    }

    return reply.status(created.replayed ? 200 : 201).send(created.data);
  });

  app.patch('/api/companies/:id', { preHandler: [authenticate] }, async (req) => {
    const { id } = req.params as { id: string };
    const body = updateCompanySchema.parse(req.body);
    const userId = req.authUser!.sub;

    const company = await prisma.company.findUnique({ where: { id } });
    if (!company) throw new AppError(404, 'Company not found');
    if (company.ownerId !== userId && req.authUser!.role !== 'SUPERADMIN') {
      throw new AppError(403, 'Only the company founder can manage this company');
    }

    if (body.dividendPayoutCents) {
      const wallet = await prisma.ledgerAccount.findFirstOrThrow({
        where: { userId, ownerType: 'USER_WALLET' },
      });
      await runSerializedTx(() =>
        prisma.$transaction(async (tx) => {
          await transferInTx(tx, {
            fromAccountId: company.treasuryAccountId,
            toAccountId: wallet.id,
            amountCents: body.dividendPayoutCents!,
            description: `Founder dividend distribution from ${company.symbol}`,
            referenceType: 'DIVIDEND',
            referenceId: company.id,
          });
        })
      );
    }

    return prisma.company.update({
      where: { id },
      data: {
        ...(body.description ? { description: body.description } : {}),
      },
      include: { stockListing: true, city: true },
    });
  });
}
