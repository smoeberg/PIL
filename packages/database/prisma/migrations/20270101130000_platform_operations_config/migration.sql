CREATE TABLE "PlatformOperationsConfig" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "hostingProvider" TEXT,
  "hostingRegion" TEXT,
  "databaseProvider" TEXT,
  "databaseRegion" TEXT,
  "storageProvider" TEXT,
  "storageRegion" TEXT,
  "backupProvider" TEXT,
  "backupRegion" TEXT,
  "emailProvider" TEXT,
  "emailRegion" TEXT,
  "rpoHours" INTEGER,
  "rtoHours" INTEGER,
  "retentionDays" INTEGER,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PlatformOperationsConfig_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PlatformOperationsConfig_singleton_id_check" CHECK ("id" = 1)
);
