export type DemoSeedEnvironment = Record<string, string | undefined>;

export function assertDemoSeedAllowed(environment: DemoSeedEnvironment): void {
  if (environment.NODE_ENV === "production") {
    throw new Error("Demo-seed er blokeret, når NODE_ENV=production.");
  }

  if (environment.PIL_DEMO_SEED_ENABLED !== "true") {
    throw new Error(
      'Demo-seed er slået fra. Sæt PIL_DEMO_SEED_ENABLED="true" eksplicit i et lokalt demo-/udviklingsmiljø.',
    );
  }

  const databaseUrl = environment.DATABASE_URL;
  if (!databaseUrl) {
    throw new Error("Demo-seed kræver DATABASE_URL til en lokal PostgreSQL-database.");
  }

  let hostname: string;
  try {
    hostname = new URL(databaseUrl).hostname.toLowerCase();
  } catch {
    throw new Error("Demo-seed kunne ikke fortolke DATABASE_URL.");
  }

  if (!["localhost", "127.0.0.1", "::1"].includes(hostname)) {
    throw new Error(
      `Demo-seed er kun tilladt mod loopback-databaser; DATABASE_URL peger på "${hostname}".`,
    );
  }
}
