-- CreateTable
CREATE TABLE "vaultr"."categories" (
    "user_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "name" VARCHAR(40) NOT NULL,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("user_id","key")
);

-- AddForeignKey
ALTER TABLE "vaultr"."categories" ADD CONSTRAINT "categories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "vaultr"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

REVOKE ALL ON TABLE "vaultr"."categories" FROM PUBLIC, anon, authenticated;
ALTER TABLE "vaultr"."categories" ENABLE ROW LEVEL SECURITY;
