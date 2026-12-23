-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "vaultr";

-- CreateTable
CREATE TABLE "vaultr"."users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vaultr"."entries" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "password_cipher" TEXT NOT NULL,
    "url" TEXT NOT NULL DEFAULT '',
    "category" TEXT NOT NULL DEFAULT 'Personal',
    "favorite" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "vaultr"."users"("email");

-- CreateIndex
CREATE INDEX "entries_user_id_created_at_idx" ON "vaultr"."entries"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "vaultr"."entries" ADD CONSTRAINT "entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "vaultr"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Only the backend table owner should access vault records.
REVOKE ALL ON SCHEMA "vaultr" FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE "vaultr"."users", "vaultr"."entries" FROM PUBLIC, anon, authenticated;
ALTER TABLE "vaultr"."users" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaultr"."entries" ENABLE ROW LEVEL SECURITY;
