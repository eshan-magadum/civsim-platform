import { FastifyInstance } from 'fastify';
import {
  adminAnnouncementSchema,
  adminFeatureFlagSchema,
  adminFraudActionSchema,
  adminMaintenanceSchema,
  adminUpdateUserSchema,
  PERMISSIONS,
} from '@civsim/shared';
import { prisma } from '@civsim/db';
import { requirePermission } from '../../utils/auth';
import { AppError, writeAuditLog } from '../../utils/errors';
import { emitGlobal, getOnlineUserCount } from '../../realtime/socket';

function toCsv(headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>): string {
  const escape = (val: string | number | boolean | null | undefined) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  return [headers.join(','), ...rows.map((r) => r.map(escape).join(','))].join('\n');
}

export async function adminRoutes(app: FastifyInstance) {
  app.get('/api/admin/overview', {
    preHandler: [requirePermission(PERMISSIONS.ANALYTICS_READ)],
  }, async () => {
    const [
      totalUsers,
      suspendedUsers,
      totalCompanies,
      totalTrades,
      openFraudAlerts,
      ledgerEntriesCount,
      maintSetting,
      maintMessage,
      recentVolume,
    ] = await Promise.all([
      prisma.user.count(),
      prisma.user.count({ where: { isSuspended: true } }),
      prisma.company.count(),
      prisma.trade.count(),
      prisma.fraudAlert.count({ where: { status: 'OPEN' } }),
      prisma.ledgerEntry.count(),
      prisma.systemSetting.findUnique({ where: { key: 'maintenance_mode' } }),
      prisma.systemSetting.findUnique({ where: { key: 'maintenance_message' } }),
      prisma.trade.aggregate({ _sum: { totalCents: true } }),
    ]);

    const mem = process.memoryUsage();
    return {
      kpis: {
        totalUsers,
        suspendedUsers,
        onlinePlayers: getOnlineUserCount(),
        totalCompanies,
        totalTrades,
        tradeVolumeCents: recentVolume._sum.totalCents ?? 0,
        openFraudAlerts,
        ledgerEntriesCount,
      },
      maintenance: {
        enabled: maintSetting?.value === 'true',
        message: maintMessage?.value ?? '',
      },
      health: {
        status: 'healthy',
        uptimeSeconds: Math.floor(process.uptime()),
        rssMb: Math.round(mem.rss / 1024 / 1024),
        heapUsedMb: Math.round(mem.heapUsed / 1024 / 1024),
        nodeVersion: process.version,
      },
    };
  });

  app.get('/api/admin/users', {
    preHandler: [requirePermission(PERMISSIONS.USERS_READ)],
  }, async (req) => {
    const q = ((req.query as { q?: string }).q ?? '').trim();
    const users = await prisma.user.findMany({
      where: q
        ? {
            OR: [
              { email: { contains: q } },
              { username: { contains: q } },
            ],
          }
        : undefined,
      include: {
        profile: { select: { displayName: true, level: true, xp: true } },
        ledgerAccounts: { where: { ownerType: 'USER_WALLET' } },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    return users.map((u) => ({
      id: u.id,
      email: u.email,
      username: u.username,
      role: u.role,
      emailVerified: u.emailVerified,
      isSuspended: u.isSuspended,
      suspendReason: u.suspendReason,
      balanceCents: u.ledgerAccounts[0]?.balanceCents ?? 0,
      profile: u.profile,
      createdAt: u.createdAt,
    }));
  });

  app.patch('/api/admin/users/:id', {
    preHandler: [requirePermission(PERMISSIONS.USERS_SUSPEND)],
  }, async (req, reply) => {
    const { id } = req.params as { id: string };
    const body = adminUpdateUserSchema.parse(req.body);
    const actor = req.authUser!;

    if (body.role !== undefined && actor.role !== 'SUPERADMIN') {
      return reply.status(403).send({ error: 'Only SUPERADMIN can assign user roles' });
    }

    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) throw new AppError(404, 'User not found');

    const updated = await prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id },
        data: {
          ...(body.role !== undefined ? { role: body.role } : {}),
          ...(body.isSuspended !== undefined
            ? {
                isSuspended: body.isSuspended,
                suspendReason: body.isSuspended ? body.suspendReason ?? 'Policy violation' : null,
              }
            : {}),
        },
      });

      if (body.isSuspended) {
        await tx.session.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      await writeAuditLog(tx, actor, 'USER_UPDATED', 'User', id, {
        role: body.role,
        isSuspended: body.isSuspended,
        suspendReason: body.suspendReason,
      });

      return user;
    });

    return {
      id: updated.id,
      email: updated.email,
      username: updated.username,
      role: updated.role,
      isSuspended: updated.isSuspended,
      suspendReason: updated.suspendReason,
    };
  });

  app.get('/api/admin/audit-logs', {
    preHandler: [requirePermission(PERMISSIONS.AUDIT_READ)],
  }, async () => {
    return prisma.adminAuditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 150,
    });
  });

  app.get('/api/admin/transactions', {
    preHandler: [requirePermission(PERMISSIONS.FINANCE_READ)],
  }, async () => {
    return prisma.ledgerEntry.findMany({
      include: {
        account: {
          select: { id: true, label: true, ownerType: true, user: { select: { username: true } } },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 150,
    });
  });

  app.get('/api/admin/fraud-alerts', {
    preHandler: [requirePermission(PERMISSIONS.FINANCE_READ)],
  }, async () => {
    return prisma.fraudAlert.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  });

  app.patch('/api/admin/fraud-alerts/:id', {
    preHandler: [requirePermission(PERMISSIONS.FINANCE_FRAUD_RESOLVE)],
  }, async (req) => {
    const { id } = req.params as { id: string };
    const body = adminFraudActionSchema.parse(req.body);
    const actor = req.authUser!;

    return prisma.$transaction(async (tx) => {
      const alert = await tx.fraudAlert.update({
        where: { id },
        data: { status: body.status, notes: body.notes },
      });
      await writeAuditLog(tx, actor, 'FRAUD_ALERT_UPDATED', 'FraudAlert', id, {
        status: body.status,
      });
      return alert;
    });
  });

  app.get('/api/admin/feature-flags', {
    preHandler: [requirePermission(PERMISSIONS.ANALYTICS_READ)],
  }, async () => {
    return prisma.featureFlag.findMany({ orderBy: { key: 'asc' } });
  });

  app.patch('/api/admin/feature-flags/:key', {
    preHandler: [requirePermission(PERMISSIONS.FEATURE_FLAGS_MANAGE)],
  }, async (req) => {
    const { key } = req.params as { key: string };
    const body = adminFeatureFlagSchema.parse(req.body);
    const actor = req.authUser!;

    return prisma.$transaction(async (tx) => {
      const flag = await tx.featureFlag.update({
        where: { key },
        data: {
          enabled: body.enabled,
          ...(body.description ? { description: body.description } : {}),
        },
      });
      await writeAuditLog(tx, actor, 'FEATURE_FLAG_TOGGLED', 'FeatureFlag', key, {
        enabled: body.enabled,
      });
      return flag;
    });
  });

  app.get('/api/admin/maintenance', {
    preHandler: [requirePermission(PERMISSIONS.ANALYTICS_READ)],
  }, async () => {
    const [enabled, message] = await Promise.all([
      prisma.systemSetting.findUnique({ where: { key: 'maintenance_mode' } }),
      prisma.systemSetting.findUnique({ where: { key: 'maintenance_message' } }),
    ]);
    return {
      enabled: enabled?.value === 'true',
      message: message?.value ?? '',
    };
  });

  app.put('/api/admin/maintenance', {
    preHandler: [requirePermission(PERMISSIONS.MAINTENANCE_MANAGE)],
  }, async (req) => {
    const body = adminMaintenanceSchema.parse(req.body);
    const actor = req.authUser!;

    await prisma.$transaction(async (tx) => {
      await tx.systemSetting.upsert({
        where: { key: 'maintenance_mode' },
        update: { value: String(body.enabled) },
        create: { key: 'maintenance_mode', value: String(body.enabled) },
      });
      if (body.message !== undefined) {
        await tx.systemSetting.upsert({
          where: { key: 'maintenance_message' },
          update: { value: body.message },
          create: { key: 'maintenance_message', value: body.message },
        });
      }
      await writeAuditLog(tx, actor, 'MAINTENANCE_MODE_UPDATED', 'SystemSetting', 'maintenance_mode', {
        enabled: body.enabled,
        message: body.message,
      });
    });

    emitGlobal('system:maintenance', { enabled: body.enabled, message: body.message });
    return { enabled: body.enabled, message: body.message };
  });

  app.get('/api/admin/announcements', {
    preHandler: [requirePermission(PERMISSIONS.ANALYTICS_READ)],
  }, async () => {
    return prisma.announcement.findMany({ orderBy: { createdAt: 'desc' } });
  });

  app.post('/api/admin/announcements', {
    preHandler: [requirePermission(PERMISSIONS.ANNOUNCEMENTS_MANAGE)],
  }, async (req, reply) => {
    const body = adminAnnouncementSchema.parse(req.body);
    const actor = req.authUser!;

    const created = await prisma.$transaction(async (tx) => {
      const ann = await tx.announcement.create({
        data: {
          title: body.title,
          body: body.body,
          severity: body.severity,
          active: true,
        },
      });
      await writeAuditLog(tx, actor, 'ANNOUNCEMENT_CREATED', 'Announcement', ann.id, {
        title: body.title,
        severity: body.severity,
      });
      return ann;
    });

    emitGlobal('system:announcement', created);
    return reply.status(201).send(created);
  });

  app.delete('/api/admin/announcements/:id', {
    preHandler: [requirePermission(PERMISSIONS.ANNOUNCEMENTS_MANAGE)],
  }, async (req) => {
    const { id } = req.params as { id: string };
    const actor = req.authUser!;

    await prisma.$transaction(async (tx) => {
      await tx.announcement.update({ where: { id }, data: { active: false } });
      await writeAuditLog(tx, actor, 'ANNOUNCEMENT_DEACTIVATED', 'Announcement', id);
    });
    return { message: 'Announcement deactivated' };
  });

  app.get('/api/admin/export/:resource', {
    preHandler: [requirePermission(PERMISSIONS.EXPORT_CSV)],
  }, async (req, reply) => {
    const { resource } = req.params as { resource: string };
    let csv = '';

    if (resource === 'users') {
      const users = await prisma.user.findMany({
        include: { ledgerAccounts: { where: { ownerType: 'USER_WALLET' } } },
        orderBy: { createdAt: 'desc' },
      });
      csv = toCsv(
        ['id', 'email', 'username', 'role', 'emailVerified', 'isSuspended', 'balanceCents', 'createdAt'],
        users.map((u) => [
          u.id,
          u.email,
          u.username,
          u.role,
          u.emailVerified,
          u.isSuspended,
          u.ledgerAccounts[0]?.balanceCents ?? 0,
          u.createdAt.toISOString(),
        ])
      );
    } else if (resource === 'transactions') {
      const entries = await prisma.ledgerEntry.findMany({
        orderBy: { createdAt: 'desc' },
        take: 1000,
      });
      csv = toCsv(
        ['id', 'txGroupId', 'accountId', 'amountCents', 'balanceAfter', 'referenceType', 'referenceId', 'description', 'createdAt'],
        entries.map((e) => [
          e.id,
          e.txGroupId,
          e.accountId,
          e.amountCents,
          e.balanceAfter,
          e.referenceType,
          e.referenceId,
          e.description,
          e.createdAt.toISOString(),
        ])
      );
    } else if (resource === 'audit-logs') {
      const logs = await prisma.adminAuditLog.findMany({
        orderBy: { createdAt: 'desc' },
        take: 1000,
      });
      csv = toCsv(
        ['id', 'actorEmail', 'actorRole', 'action', 'targetType', 'targetId', 'metadata', 'createdAt'],
        logs.map((l) => [
          l.id,
          l.actorEmail,
          l.actorRole,
          l.action,
          l.targetType,
          l.targetId,
          l.metadata,
          l.createdAt.toISOString(),
        ])
      );
    } else {
      return reply.status(400).send({ error: 'Unknown export resource' });
    }

    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', `attachment; filename="civsim-${resource}.csv"`);
    return reply.send(csv);
  });
}
