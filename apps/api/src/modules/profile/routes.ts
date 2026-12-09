import { FastifyInstance } from 'fastify';
import { updateProfileSchema } from '@civsim/shared';
import { prisma } from '@civsim/db';
import { authenticate } from '../../utils/auth';
import { awardXpInTx } from '../../utils/errors';

export async function profileRoutes(app: FastifyInstance) {
  app.get('/api/profile/me', { preHandler: [authenticate] }, async (req) => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: req.authUser!.sub },
      include: {
        profile: true,
        achievements: { include: { achievement: true } },
        ledgerAccounts: true,
        companies: { include: { stockListing: true } },
      },
    });

    const wallet = user.ledgerAccounts.find((a) => a.ownerType === 'USER_WALLET');
    const allAchievements = await prisma.achievement.findMany();

    return {
      id: user.id,
      username: user.username,
      email: user.email,
      role: user.role,
      emailVerified: user.emailVerified,
      balanceCents: wallet?.balanceCents ?? 0,
      profile: user.profile
        ? {
            ...user.profile,
            avatarConfig: JSON.parse(user.profile.avatarConfig),
          }
        : null,
      achievements: user.achievements.map((ua) => ({
        ...ua.achievement,
        unlockedAt: ua.unlockedAt,
      })),
      allAchievements,
      companies: user.companies,
    };
  });

  app.patch('/api/profile/me', { preHandler: [authenticate] }, async (req) => {
    const body = updateProfileSchema.parse(req.body);
    const userId = req.authUser!.sub;

    const updated = await prisma.$transaction(async (tx) => {
      const data: Record<string, unknown> = {};
      if (body.displayName !== undefined) data.displayName = body.displayName;
      if (body.bio !== undefined) data.bio = body.bio;
      if (body.avatarConfig !== undefined) data.avatarConfig = JSON.stringify(body.avatarConfig);

      await tx.profile.update({
        where: { userId },
        data,
      });

      if (body.avatarConfig) {
        await awardXpInTx(tx, userId, 25, 'AVATAR_ARCHITECT');
      }

      return tx.profile.findUniqueOrThrow({ where: { userId } });
    });

    return {
      ...updated,
      avatarConfig: JSON.parse(updated.avatarConfig),
    };
  });

  app.get('/api/leaderboards', async () => {
    const profiles = await prisma.profile.findMany({
      include: {
        user: {
          select: {
            id: true,
            username: true,
            isSuspended: true,
            ledgerAccounts: { where: { ownerType: 'USER_WALLET' } },
            holdings: { include: { listing: true } },
          },
        },
      },
    });

    const citizens = profiles
      .filter((p) => !p.user.isSuspended)
      .map((p) => {
        const cash = p.user.ledgerAccounts[0]?.balanceCents ?? 0;
        const equity = p.user.holdings.reduce(
          (sum, h) => sum + h.quantity * h.listing.lastPriceCents,
          0
        );
        return {
          userId: p.userId,
          username: p.user.username,
          displayName: p.displayName,
          level: p.level,
          xp: p.xp,
          cashCents: cash,
          equityCents: equity,
          netWorthCents: cash + equity,
          avatarConfig: JSON.parse(p.avatarConfig),
        };
      });

    const byNetWorth = [...citizens].sort((a, b) => b.netWorthCents - a.netWorthCents).slice(0, 20);
    const byXp = [...citizens].sort((a, b) => b.xp - a.xp).slice(0, 20);

    const companies = await prisma.stockListing.findMany({
      include: { company: { include: { city: true } } },
    });
    const topCompanies = companies
      .map((l) => ({
        symbol: l.symbol,
        name: l.company.name,
        sector: l.company.sector,
        city: l.company.city.name,
        lastPriceCents: l.lastPriceCents,
        marketCapCents: l.lastPriceCents * l.totalShares,
      }))
      .sort((a, b) => b.marketCapCents - a.marketCapCents)
      .slice(0, 15);

    return { byNetWorth, byXp, topCompanies };
  });
}
