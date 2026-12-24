BEGIN;
CREATE TABLE "vaultr"."passkeys" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT NOT NULL REFERENCES "vaultr"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "name" VARCHAR(60) NOT NULL,
  "public_key" BYTEA NOT NULL,
  "counter" BIGINT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "passkeys_user_id_idx" ON "vaultr"."passkeys"("user_id");

CREATE TABLE "vaultr"."passkey_challenges" (
  "id" TEXT PRIMARY KEY,
  "challenge" TEXT NOT NULL,
  "user_id" TEXT REFERENCES "vaultr"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "expires_at" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "passkey_challenges_expires_at_idx" ON "vaultr"."passkey_challenges"("expires_at");
REVOKE ALL ON TABLE "vaultr"."passkeys", "vaultr"."passkey_challenges" FROM PUBLIC, anon, authenticated;
ALTER TABLE "vaultr"."passkeys" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaultr"."passkey_challenges" ENABLE ROW LEVEL SECURITY;
COMMIT;
