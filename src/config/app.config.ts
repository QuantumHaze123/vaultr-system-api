const secret = process.env.JWT_SECRET;
const encryptionKey = process.env.ENCRYPTION_KEY;
if (!secret || secret.length < 32 || !encryptionKey || !/^[0-9a-fA-F]{64}$/.test(encryptionKey))
  throw new Error(
    'Set JWT_SECRET (32+ characters) and ENCRYPTION_KEY (64 hex characters) in environment',
  );
export const config = {
  ownerId: process.env.VAULT_OWNER_ID?.trim().toLowerCase(),
  jwtSecret: secret,
  encryptionKey: Buffer.from(encryptionKey, 'hex'),
  host: process.env.API_HOST || '127.0.0.1',
  port: Number(process.env.PORT || 4000),
  origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  tokenSeconds: 15 * 60,
  maxSessionSeconds: 24 * 3600,
};
