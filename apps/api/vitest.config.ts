import path from 'path';
import { defineConfig } from 'vitest/config';

const testDbPath = path.resolve(__dirname, 'tests/test.db').replace(/\\/g, '/');

export default defineConfig({
  test: {
    globals: true,
    fileParallelism: false,
    globalSetup: ['./tests/globalSetup.ts'],
    env: {
      DATABASE_URL: `file:${testDbPath}`,
      NODE_ENV: 'test',
    },
    testTimeout: 30000,
  },
});
