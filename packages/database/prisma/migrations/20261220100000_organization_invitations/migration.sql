ALTER TYPE "InvitationOutboxStatus" ADD VALUE IF NOT EXISTS 'CANCELLED';

CREATE TYPE "OrganizationInvitationStatus" AS ENUM ('PENDING', 'ACCEPTED', 'REVOKED', 'EXPIRED');

CREATE TABLE "OrganizationInvitation" (
    "id" UUID NOT NULL,
    "organizationId" UUID NOT NULL,
    "inviterId" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "role" "UserRole" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "status" "OrganizationInvitationStatus" NOT NULL DEFAULT 'PENDING',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "acceptedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "OrganizationInvitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OrganizationInvitation_tokenHash_key" ON "OrganizationInvitation"("tokenHash");
CREATE INDEX "OrganizationInvitation_organizationId_status_createdAt_idx" ON "OrganizationInvitation"("organizationId", "status", "createdAt");
CREATE INDEX "OrganizationInvitation_email_status_idx" ON "OrganizationInvitation"("email", "status");
CREATE INDEX "OrganizationInvitation_expiresAt_status_idx" ON "OrganizationInvitation"("expiresAt", "status");

ALTER TABLE "OrganizationInvitation"
    ADD CONSTRAINT "OrganizationInvitation_organizationId_fkey"
    FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "OrganizationInvitation"
    ADD CONSTRAINT "OrganizationInvitation_inviterId_fkey"
    FOREIGN KEY ("inviterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "OrganizationInvitationEmailOutbox" (
    "id" UUID NOT NULL,
    "invitationId" UUID NOT NULL,
    "tokenCiphertext" TEXT NOT NULL,
    "status" "InvitationOutboxStatus" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) DEFAULT CURRENT_TIMESTAMP,
    "leaseUntil" TIMESTAMP(3),
    "lockedBy" TEXT,
    "lastError" TEXT,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "OrganizationInvitationEmailOutbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OrganizationInvitationEmailOutbox_invitationId_key"
    ON "OrganizationInvitationEmailOutbox"("invitationId");
CREATE INDEX "OrganizationInvitationEmailOutbox_status_nextAttemptAt_createdAt_idx"
    ON "OrganizationInvitationEmailOutbox"("status", "nextAttemptAt", "createdAt");
CREATE INDEX "OrganizationInvitationEmailOutbox_status_leaseUntil_idx"
    ON "OrganizationInvitationEmailOutbox"("status", "leaseUntil");

ALTER TABLE "OrganizationInvitationEmailOutbox"
    ADD CONSTRAINT "OrganizationInvitationEmailOutbox_invitationId_fkey"
    FOREIGN KEY ("invitationId") REFERENCES "OrganizationInvitation"("id")
    ON DELETE CASCADE ON UPDATE CASCADE;
