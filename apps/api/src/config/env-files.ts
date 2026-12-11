import { config } from 'dotenv';
import { resolve } from 'node:path';

const apiDirectory = resolve(__dirname, '../..');

export function loadApiEnv() {
  config({
    path: resolve(apiDirectory, process.env.KEYCAT_ENV_FILE || '.env'),
    quiet: true,
  });
}
