ALTER TABLE "vaultr"."entries"
  DROP CONSTRAINT "entry_sign_in_method_check",
  ADD CONSTRAINT "entry_sign_in_method_check" CHECK (
    ("sign_in_method" IN ('password', 'mpin') AND "password_cipher" IS NOT NULL)
    OR ("sign_in_method" IN ('google', 'github') AND "password_cipher" IS NULL)
  );
