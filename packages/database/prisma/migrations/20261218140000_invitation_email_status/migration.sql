CREATE TYPE "InvitationEmailStatus" AS ENUM ('NOT_SENT', 'SENT', 'FAILED');

ALTER TABLE "TeachingRelationship"
  ADD COLUMN "invitationEmailStatus" "InvitationEmailStatus" NOT NULL DEFAULT 'NOT_SENT',
  ADD COLUMN "invitationEmailAttempts" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "invitationEmailLastError" TEXT,
  ADD COLUMN "invitationEmailSentAt" TIMESTAMP(3);
