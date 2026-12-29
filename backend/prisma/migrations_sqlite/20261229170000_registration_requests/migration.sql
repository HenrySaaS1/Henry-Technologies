CREATE TABLE "Registration" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "fullName" TEXT NOT NULL,
    "company" TEXT NOT NULL,
    "interests" TEXT NOT NULL,
    "passwordHash" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notifiedAt" DATETIME,
    "approvedAt" DATETIME,
    "workspace" TEXT,
    "activatedEmailAt" DATETIME
);
CREATE UNIQUE INDEX "Registration_email_key" ON "Registration"("email");
