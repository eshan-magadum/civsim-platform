import { Prisma } from '@prisma/client';
import { AccessTokenPayload } from './auth';

export class AppError extends Error {
  statusCode: number;
  constructor(statusCode: number, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.name = 'AppError';
  }
}

export async function awardXpInTx(
  tx: Prisma.TransactionClient,
  userId: string,
  xpDelta: number,
  achievementCode?: string
) {
  const profile = await tx.profile.findUnique({ where: { userId } });
  if (!profile) return;

  let totalXp = profile.xp + xpDelta;

  if (achievementCode) {
    const ach = await tx.achievement.findUnique({ where: { code: achievementCode } });
    if (ach) {
      const existing = await tx.userAchievement.findUnique({
        where: { userId_achievementId: { userId, achievementId: ach.id } },
      });
      if (!existing) {
        await tx.userAchievement.create({
          data: { userId, achievementId: ach.id },
        });
        totalXp += ach.xpReward;
        await tx.notification.create({
          data: {
            userId,
            type: 'ACHIEVEMENT',
            title: `Achievement Unlocked: ${ach.title}`,
            body: `${ach.description} (+${ach.xpReward} XP)`,
          },
        });
      }
    }
  }

  const newLevel = Math.floor(totalXp / 500) + 1;
  await tx.profile.update({
    where: { userId },
    data: { xp: totalXp, level: newLevel },
  });
}

export async function writeAuditLog(
  tx: Prisma.TransactionClient,
  actor: AccessTokenPayload,
  action: string,
  targetType: string,
  targetId: string,
  metadata: Record<string, unknown> = {}
) {
  await tx.adminAuditLog.create({
    data: {
      actorId: actor.sub,
      actorEmail: actor.email,
      actorRole: actor.role,
      action,
      targetType,
      targetId,
      metadata: JSON.stringify(metadata),
    },
  });
}
