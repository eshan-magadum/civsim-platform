import { FastifyInstance } from 'fastify';
import { investCitySchema } from '@civsim/shared';
import {
  getSystemTreasuryAccountId,
  prisma,
  runSerializedTx,
  transferInTx,
} from '@civsim/db';
import { authenticate } from '../../utils/auth';
import { AppError, awardXpInTx } from '../../utils/errors';
import { emitGlobal, getOnlineUserCount } from '../../realtime/socket';

export async function worldRoutes(app: FastifyInstance) {
  app.get('/api/world/map', async () => {
    const [regions, announcements, userCount, companyCount, tradeCount] = await Promise.all([
      prisma.worldRegion.findMany({
        include: {
          cities: {
            include: {
              _count: { select: { companies: true } },
            },
            orderBy: { gdpCents: 'desc' },
          },
        },
        orderBy: { name: 'asc' },
      }),
      prisma.announcement.findMany({
        where: { active: true },
        orderBy: { createdAt: 'desc' },
        take: 5,
      }),
      prisma.user.count({ where: { isSuspended: false } }),
      prisma.company.count(),
      prisma.trade.count(),
    ]);

    const totalGdpCents = regions.reduce(
      (sum, r) => sum + r.cities.reduce((cSum, c) => cSum + c.gdpCents, 0),
      0
    );

    return {
      stats: {
        citizens: userCount,
        onlinePlayers: getOnlineUserCount(),
        companies: companyCount,
        totalTrades: tradeCount,
        totalGdpCents,
      },
      announcements,
      regions,
    };
  });

  app.post('/api/world/cities/:id/invest', { preHandler: [authenticate] }, async (req, reply) => {
    const flag = await prisma.featureFlag.findUnique({ where: { key: 'city_investments' } });
    if (flag && !flag.enabled) {
      return reply.status(503).send({ error: 'City investments are temporarily disabled' });
    }

    const { id: cityId } = req.params as { id: string };
    const body = investCitySchema.parse(req.body);
    const idempotencyKey = req.headers['idempotency-key'] as string | undefined;
    const userId = req.authUser!.sub;

    const treasuryId = await getSystemTreasuryAccountId();

    const result = await runSerializedTx(() =>
      prisma.$transaction(async (tx) => {
        if (idempotencyKey) {
          const existing = await tx.idempotencyRecord.findUnique({ where: { key: idempotencyKey } });
          if (existing) {
            return JSON.parse(existing.responseBody);
          }
        }

        const city = await tx.city.findUnique({ where: { id: cityId } });
        if (!city) throw new AppError(404, 'City not found');

        const wallet = await tx.ledgerAccount.findFirst({
          where: { userId, ownerType: 'USER_WALLET' },
        });
        if (!wallet) throw new AppError(404, 'User wallet not found');

        const transfer = await transferInTx(tx, {
          fromAccountId: wallet.id,
          toAccountId: treasuryId,
          amountCents: body.amountCents,
          description: `Municipal infrastructure investment in ${city.name}`,
          referenceType: 'CITY_INVEST',
          referenceId: city.id,
        });

        const gdpBoost = Math.round(body.amountCents * 1.4);
        const popBoost = Math.max(100, Math.floor(body.amountCents / 500));
        const newGdp = city.gdpCents + gdpBoost;
        const newInfra = Math.min(10, Math.floor(newGdp / 25_000_000) + 1);

        const updatedCity = await tx.city.update({
          where: { id: city.id },
          data: {
            gdpCents: newGdp,
            population: city.population + popBoost,
            infrastructureLvl: Math.max(city.infrastructureLvl, newInfra),
          },
        });

        await awardXpInTx(tx, userId, 75, 'FIRST_INVESTMENT');

        const payload = {
          city: updatedCity,
          balanceAfterCents: transfer.fromBalanceAfter,
          txGroupId: transfer.txGroupId,
        };

        if (idempotencyKey) {
          await tx.idempotencyRecord.create({
            data: {
              key: idempotencyKey,
              scope: 'city:invest',
              responseStatus: 200,
              responseBody: JSON.stringify(payload),
            },
          });
        }

        return payload;
      })
    );

    emitGlobal('world:cityUpdated', result.city);
    return result;
  });
}
