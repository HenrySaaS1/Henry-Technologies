BEGIN;
CREATE TABLE "Registration" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "interests" TEXT NOT NULL,
    "passwordHash" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notifiedAt" TIMESTAMP(3),
    "approvedAt" TIMESTAMP(3),
    "workspace" TEXT,
    "activatedEmailAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "Registration_email_key" ON "Registration"("email");
-- Only the trusted database owner / backend service may read pending requests.
ALTER TABLE "Registration" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "Registration" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "Registration" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "Registration" FROM authenticated;
  END IF;
END $$;
COMMIT;
