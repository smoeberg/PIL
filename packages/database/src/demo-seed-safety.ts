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
}
