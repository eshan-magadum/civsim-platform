import { execSync } from 'child_process';
import fs from 'fs';
import path from 'path';

export async function setup() {
  const testDbFile = path.resolve(__dirname, 'test.db');
  if (fs.existsSync(testDbFile)) {
    fs.unlinkSync(testDbFile);
  }
  const dbUrl = `file:${testDbFile.replace(/\\/g, '/')}`;
  process.env.DATABASE_URL = dbUrl;

  const schemaPath = path.resolve(__dirname, '../../../packages/db/prisma/schema.prisma');
  execSync(`npx prisma db push --schema="${schemaPath}" --skip-generate --accept-data-loss`, {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: dbUrl },
  });

  const { seedDatabase, prisma } = await import('@civsim/db');
  await seedDatabase();
  await prisma.$disconnect();
}
