import path from 'path';
import { PrismaClient } from '@prisma/client';

function resolveDefaultDbUrl(): string {
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.trim().length > 0) {
    return process.env.DATABASE_URL;
  }
  const dbPath = path.resolve(__dirname, '../prisma/dev.db').replace(/\\/g, '/');
  return `file:${dbPath}`;
}

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = resolveDefaultDbUrl();
}

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

export const prisma: PrismaClient =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}
