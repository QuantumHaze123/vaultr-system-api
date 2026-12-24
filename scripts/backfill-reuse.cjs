// Run after prisma migrate deploy and npm run build, with the API environment loaded.
const { PrismaClient } = require('@prisma/client');
const { EncryptionService } = require('../dist/shared/encryption/encryption.service');
const { reuseTag } = require('../dist/modules/vault/reuse-tag');
const db = new PrismaClient();
const encryption = new EncryptionService();

async function backfill() {
  const missing = { signInMethod: 'password', passwordCipher: { not: null }, reuseTag: null };
  for (;;) {
    const rows = await db.entry.findMany({
      where: missing,
      take: 100,
      select: { id: true, userId: true, passwordCipher: true },
    });
    if (!rows.length) break;
    await db.$transaction(
      rows.map(({ id, userId, passwordCipher }) =>
        db.entry.updateMany({
          where: { id, userId, passwordCipher, reuseTag: null, signInMethod: 'password' },
          data: { reuseTag: reuseTag(userId, encryption.decrypt(passwordCipher)) },
        }),
      ),
    );
  }
  console.log('No saved passwords are missing reuse tags.');
}
backfill()
  .catch(() => {
    console.error('Backfill failed. Check the database connection and API encryption key.');
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
