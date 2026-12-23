ALTER TABLE "vaultr"."entries"
  ADD COLUMN "sign_in_method" TEXT NOT NULL DEFAULT 'password',
  ALTER COLUMN "password_cipher" DROP NOT NULL,
  ADD CONSTRAINT "entry_sign_in_method_check" CHECK (
    ("sign_in_method" = 'password' AND "password_cipher" IS NOT NULL)
    OR ("sign_in_method" IN ('google', 'github') AND "password_cipher" IS NULL)
  );
