import { execSync } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const apiUrl = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

const env = {
  ...process.env,
  STATIC_EXPORT: 'true',
  NEXT_PUBLIC_API_URL: apiUrl,
};

console.log(`Building Wasmer static exports with NEXT_PUBLIC_API_URL=${apiUrl}`);

execSync('npm run build --workspace=@civsim/shared', { cwd: rootDir, stdio: 'inherit', env });
execSync('npm run build --workspace=@civsim/web', { cwd: rootDir, stdio: 'inherit', env });
execSync('npm run build --workspace=@civsim/admin', { cwd: rootDir, stdio: 'inherit', env });

console.log('Wasmer static exports ready in apps/web/out and apps/admin/out.');
