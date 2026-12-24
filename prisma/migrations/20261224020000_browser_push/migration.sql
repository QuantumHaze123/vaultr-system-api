BEGIN;
CREATE TABLE "vaultr"."push_devices" (
  "id" TEXT PRIMARY KEY,
  "user_id" TEXT NOT NULL REFERENCES "vaultr"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "subscription" TEXT NOT NULL,
  "zone" TEXT NOT NULL,
  "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "push_devices_user_id_idx" ON "vaultr"."push_devices"("user_id");
CREATE TABLE "vaultr"."push_deliveries" (
  "device_id" TEXT NOT NULL REFERENCES "vaultr"."push_devices"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "occurrence" TEXT NOT NULL,
  "due" TIMESTAMP(3) NOT NULL,
  "kind" TEXT NOT NULL,
  "sent" BOOLEAN NOT NULL DEFAULT false,
  "read" BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY ("device_id","occurrence")
);
CREATE INDEX "push_deliveries_due_idx" ON "vaultr"."push_deliveries"("due");
REVOKE ALL ON TABLE "vaultr"."push_devices","vaultr"."push_deliveries" FROM PUBLIC, anon, authenticated;
ALTER TABLE "vaultr"."push_devices" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "vaultr"."push_deliveries" ENABLE ROW LEVEL SECURITY;
COMMIT;
