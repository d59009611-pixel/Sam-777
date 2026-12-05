import { execSync } from 'child_process';
import path from 'path';

export default async function globalSetup() {
  require('./setup-env');
  execSync('npx prisma migrate reset --force --skip-seed --skip-generate', {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: process.env.OWNER_DATABASE_URL },
    stdio: 'pipe',
  });
}
