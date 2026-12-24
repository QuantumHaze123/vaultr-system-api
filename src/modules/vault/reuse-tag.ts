import { createHmac, hkdfSync } from 'node:crypto';
import { config } from '../../config/app.config';

// Keep equality comparisons scoped to one user and separate from AES encryption.
const key = Buffer.from(hkdfSync('sha256', config.encryptionKey, '', 'vault-r/password-reuse/v1', 32));
export function reuseTag(userId: string, password: string) {
  return createHmac('sha256', key).update(userId).update('\0').update(password).digest('hex');
}
