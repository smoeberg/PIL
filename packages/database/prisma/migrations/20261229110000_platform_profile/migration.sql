CREATE TABLE "PlatformProfile" (
  "id" INTEGER NOT NULL DEFAULT 1,
  "displayName" TEXT,
  "legalName" TEXT,
  "cvrNumber" TEXT,
  "addressLine1" TEXT,
  "postalCode" TEXT,
  "city" TEXT,
  "region" TEXT,
  "country" TEXT,
  "contactName" TEXT,
  "contactEmail" TEXT,
  "contactPhone" TEXT,
  "website" TEXT,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PlatformProfile_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "PlatformProfile_singleton_id_check" CHECK ("id" = 1)
);
