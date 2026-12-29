-- Existing requests remain valid. New submissions require a phone number in the API.
ALTER TABLE "Registration" ADD COLUMN "website" TEXT;
ALTER TABLE "Registration" ADD COLUMN "phone" TEXT;
