CREATE TABLE "MailServerConfig" (
  "id" TEXT NOT NULL DEFAULT 'global',
  "host" TEXT NOT NULL,
  "port" INTEGER NOT NULL DEFAULT 587,
  "secure" BOOLEAN NOT NULL DEFAULT false,
  "username" TEXT,
  "encryptedPassword" TEXT,
  "fromEmail" TEXT NOT NULL,
  "fromName" TEXT NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "MailServerConfig_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EmailTemplate" (
  "id" UUID NOT NULL,
  "key" TEXT NOT NULL,
  "locale" TEXT NOT NULL DEFAULT 'da-DK',
  "subject" TEXT NOT NULL,
  "textBody" TEXT NOT NULL,
  "htmlBody" TEXT,
  "version" INTEGER NOT NULL DEFAULT 1,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EmailTemplate_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "EmailTemplateRevision" (
  "id" UUID NOT NULL,
  "templateId" UUID NOT NULL,
  "version" INTEGER NOT NULL,
  "subject" TEXT NOT NULL,
  "textBody" TEXT NOT NULL,
  "htmlBody" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmailTemplateRevision_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "EmailTemplate_key_locale_key" ON "EmailTemplate"("key", "locale");
CREATE UNIQUE INDEX "EmailTemplateRevision_templateId_version_key" ON "EmailTemplateRevision"("templateId", "version");
CREATE INDEX "EmailTemplateRevision_templateId_createdAt_idx" ON "EmailTemplateRevision"("templateId", "createdAt");

ALTER TABLE "EmailTemplateRevision"
  ADD CONSTRAINT "EmailTemplateRevision_templateId_fkey"
  FOREIGN KEY ("templateId") REFERENCES "EmailTemplate"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

INSERT INTO "EmailTemplate" ("id", "key", "locale", "subject", "textBody", "version", "updatedAt")
VALUES
  (gen_random_uuid(), 'magic_link', 'da-DK', 'Dit log ind-link til Pil',
   E'Hej\n\nKlik på linket for at logge ind i Pil. Linket kan kun bruges én gang og udløber efter 15 minutter:\n\n{{link}}\n\nHvis du ikke har bedt om linket, kan du ignorere denne e-mail.\n',
   1, CURRENT_TIMESTAMP),
  (gen_random_uuid(), 'invitation', 'da-DK', 'Du er inviteret som elev i Pil',
   E'Hej\n\n{{teacherName}} har inviteret dig som elev i Pil. Log ind med denne e-mailadresse for at acceptere invitationen:\n\n{{loginUrl}}\n',
   1, CURRENT_TIMESTAMP);
