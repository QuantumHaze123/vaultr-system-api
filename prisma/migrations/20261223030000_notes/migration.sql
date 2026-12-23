-- CreateTable
CREATE TABLE "vaultr"."notes" (
    "id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "notes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notes_user_id_updated_at_idx" ON "vaultr"."notes"("user_id", "updated_at");

-- AddForeignKey
ALTER TABLE "vaultr"."notes" ADD CONSTRAINT "notes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "vaultr"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

REVOKE ALL ON TABLE "vaultr"."notes" FROM PUBLIC, anon, authenticated;
ALTER TABLE "vaultr"."notes" ENABLE ROW LEVEL SECURITY;
