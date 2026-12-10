import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEV_FALLBACK_SECRET = 'dev_satoshidca_secret_change_me';

/**
 * Loads server/.env first, then falls back to root .env for any unset keys.
 */
export function loadEnv() {
  dotenv.config({ path: path.resolve(__dirname, '../.env') });
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
}

/**
 * Returns JWT_SECRET and enforces a non-default secret in production.
 */
export function getJwtSecret() {
  const secret = (process.env.JWT_SECRET || '').trim();
  if (
    process.env.NODE_ENV === 'production' &&
    (!secret || secret === DEV_FALLBACK_SECRET || secret === 'replace_with_a_long_random_secret_string')
  ) {
    throw new Error('JWT_SECRET must be set to a strong secret in production.');
  }
  return secret || DEV_FALLBACK_SECRET;
}
