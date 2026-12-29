-- Only newly submitted registrations queue a confirmation. Existing rows stay null.
ALTER TABLE "Registration" ADD COLUMN "confirmationDueAt" TIMESTAMP(3);
