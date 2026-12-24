CREATE TABLE "vaultr"."calendar_items" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT NOT NULL REFERENCES "vaultr"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "content" TEXT NOT NULL,
  "version" INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX "calendar_items_user_id_idx" ON "vaultr"."calendar_items"("user_id");
REVOKE ALL ON TABLE "vaultr"."calendar_items" FROM PUBLIC, anon, authenticated;
ALTER TABLE "vaultr"."calendar_items" ENABLE ROW LEVEL SECURITY;
