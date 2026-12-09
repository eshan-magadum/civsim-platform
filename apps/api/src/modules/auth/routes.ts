import crypto from 'crypto';
import { FastifyInstance } from 'fastify';
import {
  DEFAULT_AVATAR_CONFIG,
  forgotPasswordSchema,
  getPermissionsForRole,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
} from '@civsim/shared';
import {
  getSystemTreasuryAccountId,
  hashPassword,
  prisma,
  runSerializedTx,
  transferInTx,
  verifyPassword,
} from '@civsim/db';
import {
  authenticate,
  hashToken,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../utils/auth';
import { awardXpInTx } from '../../utils/errors';

export async function authRoutes(app: FastifyInstance) {
  app.post('/api/auth/register', {
    config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
  }, async (req, reply) => {
    const flag = await prisma.featureFlag.findUnique({ where: { key: 'public_registration' } });
    if (flag && !flag.enabled) {
      return reply.status(503).send({ error: 'Public registration is currently disabled by administrators' });
    }

    const body = registerSchema.parse(req.body);
    const emailLower = body.email.toLowerCase();

    const existing = await prisma.user.findFirst({
      where: { OR: [{ email: emailLower }, { username: body.username }] },
    });
    if (existing) {
      return reply.status(409).send({ error: 'Email or username already taken' });
    }

    const treasuryId = await getSystemTreasuryAccountId();
    const verifyToken = crypto.randomBytes(24).toString('hex');
    const passwordHash = hashPassword(body.password);

    const created = await runSerializedTx(() =>
      prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: {
            email: emailLower,
            username: body.username,
            passwordHash,
            role: 'USER',
            emailVerified: false,
            profile: {
              create: {
                displayName: body.username,
                bio: 'New citizen of the CivSim Federation.',
                xp: 50,
                level: 1,
                avatarConfig: JSON.stringify(DEFAULT_AVATAR_CONFIG),
              },
            },
            ledgerAccounts: {
              create: [
                {
                  ownerType: 'USER_WALLET',
                  label: `${body.username} Wallet`,
                  balanceCents: 0,
                },
                {
                  ownerType: 'USER_ESCROW',
                  label: `${body.username} Escrow`,
                  balanceCents: 0,
                },
              ],
            },
            verificationTokens: {
              create: {
                token: verifyToken,
                expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
              },
            },
          },
          include: { ledgerAccounts: true, profile: true },
        });

        const wallet = user.ledgerAccounts.find((a) => a.ownerType === 'USER_WALLET')!;
        await transferInTx(tx, {
          fromAccountId: treasuryId,
          toAccountId: wallet.id,
          amountCents: 2_500_000, // $25,000.00 starter capital
          description: 'New Citizen Federation Starter Grant',
          referenceType: 'STARTER_GRANT',
          referenceId: user.id,
          allowNegativeSource: true,
        });

        return user;
      })
    );

    return reply.status(201).send({
      message: 'Registration successful. Please verify your email.',
      user: {
        id: created.id,
        email: created.email,
        username: created.username,
        role: created.role,
        emailVerified: created.emailVerified,
      },
      devVerificationToken: verifyToken,
    });
  });

  app.post('/api/auth/verify-email', async (req, reply) => {
    const body = verifyEmailSchema.parse(req.body);

    const record = await prisma.verificationToken.findUnique({ where: { token: body.token } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      return reply.status(400).send({ error: 'Invalid or expired verification token' });
    }

    await prisma.$transaction(async (tx) => {
      await tx.verificationToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      });
      await tx.user.update({
        where: { id: record.userId },
        data: { emailVerified: true },
      });
      await awardXpInTx(tx, record.userId, 100, 'CITIZEN_VERIFIED');
    });

    return { message: 'Email verified successfully' };
  });

  app.post('/api/auth/login', {
    config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
  }, async (req, reply) => {
    const body = loginSchema.parse(req.body);
    const emailLower = body.email.toLowerCase();

    const user = await prisma.user.findUnique({
      where: { email: emailLower },
      include: { profile: true, ledgerAccounts: true },
    });

    if (!user || !verifyPassword(body.password, user.passwordHash)) {
      return reply.status(401).send({ error: 'Invalid email or password' });
    }

    if (user.isSuspended) {
      return reply.status(403).send({
        error: `Account suspended${user.suspendReason ? `: ${user.suspendReason}` : ''}`,
      });
    }

    const sessionId = crypto.randomUUID();
    const refreshToken = signRefreshToken(user.id, sessionId);
    const accessToken = signAccessToken({
      sub: user.id,
      email: user.email,
      username: user.username,
      role: user.role,
    });

    await prisma.session.create({
      data: {
        id: sessionId,
        userId: user.id,
        refreshTokenHash: hashToken(refreshToken),
        userAgent: req.headers['user-agent'] ?? null,
        ipAddress: req.ip,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    reply.setCookie('civsim_refresh', refreshToken, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 24 * 60 * 60,
    });

    const wallet = user.ledgerAccounts.find((a) => a.ownerType === 'USER_WALLET');
    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        role: user.role,
        permissions: getPermissionsForRole(user.role),
        emailVerified: user.emailVerified,
        balanceCents: wallet?.balanceCents ?? 0,
        profile: user.profile,
      },
    };
  });

  app.post('/api/auth/refresh', async (req, reply) => {
    const bodyToken = (req.body as { refreshToken?: string } | undefined)?.refreshToken;
    const cookieToken = (req.cookies as Record<string, string> | undefined)?.civsim_refresh;
    const token = bodyToken || cookieToken;
    if (!token) {
      return reply.status(401).send({ error: 'Refresh token missing' });
    }

    try {
      const payload = verifyRefreshToken(token);
      const tokenHash = hashToken(token);
      const session = await prisma.session.findUnique({
        where: { refreshTokenHash: tokenHash },
        include: { user: true },
      });

      if (!session || session.revokedAt || session.expiresAt < new Date() || session.user.isSuspended) {
        return reply.status(401).send({ error: 'Session revoked or expired' });
      }

      const newSessionId = crypto.randomUUID();
      const newRefresh = signRefreshToken(session.user.id, newSessionId);
      const newAccess = signAccessToken({
        sub: session.user.id,
        email: session.user.email,
        username: session.user.username,
        role: session.user.role,
      });

      await prisma.$transaction([
        prisma.session.update({
          where: { id: session.id },
          data: { revokedAt: new Date() },
        }),
        prisma.session.create({
          data: {
            id: newSessionId,
            userId: session.user.id,
            refreshTokenHash: hashToken(newRefresh),
            userAgent: req.headers['user-agent'] ?? null,
            ipAddress: req.ip,
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
        }),
      ]);

      reply.setCookie('civsim_refresh', newRefresh, {
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
        maxAge: 7 * 24 * 60 * 60,
      });

      return { accessToken: newAccess, refreshToken: newRefresh, sid: payload.sid };
    } catch {
      return reply.status(401).send({ error: 'Invalid refresh token' });
    }
  });

  app.post('/api/auth/logout', async (req, reply) => {
    const bodyToken = (req.body as { refreshToken?: string } | undefined)?.refreshToken;
    const cookieToken = (req.cookies as Record<string, string> | undefined)?.civsim_refresh;
    const token = bodyToken || cookieToken;

    if (token) {
      await prisma.session.updateMany({
        where: { refreshTokenHash: hashToken(token) },
        data: { revokedAt: new Date() },
      });
    }
    reply.clearCookie('civsim_refresh', { path: '/' });
    return { message: 'Logged out' };
  });

  app.post('/api/auth/forgot-password', {
    config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
  }, async (req) => {
    const body = forgotPasswordSchema.parse(req.body);
    const user = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (!user) {
      return { message: 'If that email exists, a reset token has been generated.' };
    }

    const token = crypto.randomBytes(24).toString('hex');
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        token,
        expiresAt: new Date(Date.now() + 60 * 60 * 1000),
      },
    });

    return {
      message: 'Password reset token generated.',
      devResetToken: token,
    };
  });

  app.post('/api/auth/reset-password', async (req, reply) => {
    const body = resetPasswordSchema.parse(req.body);
    const record = await prisma.passwordResetToken.findUnique({ where: { token: body.token } });
    if (!record || record.usedAt || record.expiresAt < new Date()) {
      return reply.status(400).send({ error: 'Invalid or expired reset token' });
    }

    await prisma.$transaction([
      prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash: hashPassword(body.newPassword) },
      }),
      prisma.session.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);

    return { message: 'Password reset successfully' };
  });

  app.get('/api/auth/me', { preHandler: [authenticate] }, async (req) => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: req.authUser!.sub },
      include: {
        profile: true,
        ledgerAccounts: true,
        achievements: { include: { achievement: true } },
      },
    });
    const wallet = user.ledgerAccounts.find((a) => a.ownerType === 'USER_WALLET');
    const escrow = user.ledgerAccounts.find((a) => a.ownerType === 'USER_ESCROW');

    return {
      id: user.id,
      email: user.email,
      username: user.username,
      role: user.role,
      permissions: getPermissionsForRole(user.role),
      emailVerified: user.emailVerified,
      balanceCents: wallet?.balanceCents ?? 0,
      escrowCents: escrow?.balanceCents ?? 0,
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
    };
  });
}
