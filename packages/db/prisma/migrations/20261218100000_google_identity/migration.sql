-- Sign-in with Google (decision of 18 December 2026): the linked Google account of a user.
ALTER TABLE "User" ADD COLUMN "googleSub" TEXT,
ADD COLUMN "googleEmail" TEXT,
ADD COLUMN "googleLinkedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "User_googleSub_key" ON "User"("googleSub");
