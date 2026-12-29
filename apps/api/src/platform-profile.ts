import type { PrismaClient } from "@pil/database";

export type PlatformProfileRecord = {
  displayName: string | null;
  legalName: string | null;
  cvrNumber: string | null;
  addressLine1: string | null;
  postalCode: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  website: string | null;
};

const NOT_CONFIGURED = "Ikke konfigureret";

/** Reads the platform identity from its sole database source. Never supplies company defaults. */
export async function loadPlatformProfile(prisma: PrismaClient): Promise<PlatformProfileRecord | null> {
  return prisma.platformProfile.findUnique({
    where: { id: 1 },
    select: {
      displayName: true, legalName: true, cvrNumber: true, addressLine1: true,
      postalCode: true, city: true, region: true, country: true, contactName: true,
      contactEmail: true, contactPhone: true, website: true,
    },
  });
}

/** Explicit status text prevents missing identity fields from silently becoming empty values. */
export function platformProfileTemplateVariables(profile: PlatformProfileRecord | null): Record<string, string> {
  const value = (field: keyof PlatformProfileRecord) => profile?.[field]?.trim() || NOT_CONFIGURED;
  return {
    companyDisplayName: value("displayName"),
    companyLegalName: value("legalName"),
    companyCvrNumber: value("cvrNumber"),
    companyAddressLine1: value("addressLine1"),
    companyPostalCode: value("postalCode"),
    companyCity: value("city"),
    companyRegion: value("region"),
    companyCountry: value("country"),
    companyContactName: value("contactName"),
    companyContactEmail: value("contactEmail"),
    companyContactPhone: value("contactPhone"),
    companyWebsite: value("website"),
  };
}

/** A transactional email must not be sent with an invented or stale sender identity. */
export function requirePlatformSenderName(profile: PlatformProfileRecord | null): string {
  const name = profile?.displayName?.trim() || profile?.legalName?.trim();
  if (!name) {
    throw new Error("PIL's virksomhedsprofil mangler visningsnavn eller juridisk navn. E-mail er ikke sendt.");
  }
  return name;
}
