-- PostgreSQL. Replace the old constraint atomically. No changes to existing accounts.
BEGIN;
SET LOCAL lock_timeout = '5s';
ALTER TABLE "public"."User"
  DROP CONSTRAINT "User_role_allowed",
  ADD CONSTRAINT "User_role_allowed" CHECK (
    "role" IN ('USER','ADMIN') AND
    ("role" <> 'ADMIN' OR "slug" IN ('loco','aviora','harland'))
  );
COMMIT;
