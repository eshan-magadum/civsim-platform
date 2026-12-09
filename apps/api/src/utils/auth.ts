import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { FastifyReply, FastifyRequest } from 'fastify';
import { hasPermission, isAdminRole, Permission } from '@civsim/shared';
import { prisma } from '@civsim/db';

const ACCESS_SECRET = process.env.JWT_SECRET || 'civsim-dev-access-secret-change-in-production-32chars';
const REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'civsim-dev-refresh-secret-change-in-production-32chars';

export interface AccessTokenPayload {
  sub: string;
  email: string;
  username: string;
  role: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AccessTokenPayload;
  }
}

export function signAccessToken(payload: AccessTokenPayload): string {
  return jwt.sign(payload, ACCESS_SECRET, { expiresIn: '15m' });
}

export function signRefreshToken(userId: string, sessionId: string): string {
  return jwt.sign({ sub: userId, sid: sessionId }, REFRESH_SECRET, { expiresIn: '7d' });
}

export function verifyAccessToken(token: string): AccessTokenPayload {
  return jwt.verify(token, ACCESS_SECRET) as AccessTokenPayload;
}

export function verifyRefreshToken(token: string): { sub: string; sid: string } {
  return jwt.verify(token, REFRESH_SECRET) as { sub: string; sid: string };
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export async function authenticate(req: FastifyRequest, reply: FastifyReply) {
  const authHeader = req.headers.authorization;
  const cookieToken = (req.cookies as Record<string, string> | undefined)?.civsim_access;
  const rawToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : cookieToken;

  if (!rawToken) {
    return reply.status(401).send({ error: 'Authentication required' });
  }

  try {
    const payload = verifyAccessToken(rawToken);
    const dbUser = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, email: true, username: true, role: true, isSuspended: true, suspendReason: true },
    });
    if (!dbUser) {
      return reply.status(401).send({ error: 'User no longer exists' });
    }
    if (dbUser.isSuspended) {
      return reply.status(403).send({
        error: `Account suspended${dbUser.suspendReason ? `: ${dbUser.suspendReason}` : ''}`,
      });
    }
    req.authUser = {
      sub: dbUser.id,
      email: dbUser.email,
      username: dbUser.username,
      role: dbUser.role,
    };
  } catch {
    return reply.status(401).send({ error: 'Invalid or expired access token' });
  }
}

export function requirePermission(permission: Permission) {
  return async (req: FastifyRequest, reply: FastifyReply) => {
    await authenticate(req, reply);
    if (reply.sent || !req.authUser) return;

    if (!isAdminRole(req.authUser.role) || !hasPermission(req.authUser.role, permission)) {
      return reply.status(403).send({
        error: `Forbidden: missing permission ${permission}`,
      });
    }
  };
}
