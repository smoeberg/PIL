-- Sender identity is maintained only in PlatformProfile.
-- Do not copy the legacy value: it may be stale or may have been entered as a
-- hard-coded product label rather than verified legal/business information.
ALTER TABLE "MailServerConfig" DROP COLUMN "fromName";
