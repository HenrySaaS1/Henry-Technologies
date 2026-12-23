-- Existing accounts remain unprivileged. Only backend operators assign ADMIN.
ALTER TABLE "User" ADD COLUMN "role" TEXT NOT NULL DEFAULT 'USER'
  CONSTRAINT "User_role_allowed" CHECK ("role" IN ('USER', 'ADMIN') AND ("role" <> 'ADMIN' OR "slug" = 'loco'));
