-- Closed beta: "Demander un accès" waiting list (one row per phone number).
-- CreateEnum
CREATE TYPE "WaitlistProfile" AS ENUM ('STUDENT', 'TEACHER', 'RESEARCHER', 'INSTITUTION');

-- CreateTable
CREATE TABLE "WaitlistEntry" (
    "id" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "firstName" TEXT NOT NULL DEFAULT '',
    "email" TEXT,
    "profile" "WaitlistProfile" NOT NULL,
    "institution" TEXT NOT NULL DEFAULT '',
    "locale" "Locale" NOT NULL,
    "consentAt" TIMESTAMP(3) NOT NULL,
    "invitedAt" TIMESTAMP(3),
    "betaInvitationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WaitlistEntry_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WaitlistEntry_phone_key" ON "WaitlistEntry"("phone");

-- CreateIndex
CREATE INDEX "WaitlistEntry_profile_createdAt_idx" ON "WaitlistEntry"("profile", "createdAt");

-- CreateIndex
CREATE INDEX "WaitlistEntry_createdAt_idx" ON "WaitlistEntry"("createdAt");

-- AddForeignKey
ALTER TABLE "WaitlistEntry" ADD CONSTRAINT "WaitlistEntry_betaInvitationId_fkey" FOREIGN KEY ("betaInvitationId") REFERENCES "BetaInvitation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

