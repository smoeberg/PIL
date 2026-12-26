import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import EmbeddedPostgres from "embedded-postgres";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));
const apiDir = fileURLToPath(new URL("..", import.meta.url));

const testArgs = ["exec", "tsx", "--test", "src/*.test.ts"];

function run(
  command: string,
  args: string[],
  options: { cwd: string; env?: NodeJS.ProcessEnv; shell?: boolean },
): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn(command, args, { stdio: "inherit", ...options });
    child.on("error", (error) => {
      console.error(error);
      resolve(1);
    });
    child.on("close", (code) => resolve(code ?? 1));
  });
}

function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function main() {
  const env = { ...process.env };
  if (process.env.DATABASE_URL || process.env.CI !== "true") {
    process.exitCode = await run("pnpm", testArgs, { cwd: apiDir, shell: true, env });
    return;
  }

  const port = await findFreePort();
  const databaseDir = await mkdtemp(join(tmpdir(), "pil-pg-"));
  const pg = new EmbeddedPostgres({
    databaseDir,
    user: "pil",
    password: "pil_embedded_ci",
    port,
    persistent: false,
  });

  let exitCode = 1;
  try {
    await pg.initialise();
    await pg.start();
    await pg.createDatabase("pil");
    const databaseUrl = `postgresql://pil:pil_embedded_ci@127.0.0.1:${port}/pil?schema=public`;
    console.log(`Embedded Postgres kører på 127.0.0.1:${port}. Kører migrationer og seed.`);
    exitCode = await run("pnpm", ["--filter", "@pil/database", "migrate:deploy"], {
      cwd: repoRoot,
      env: { ...env, DATABASE_URL: databaseUrl },
    });
    if (exitCode === 0) {
      exitCode = await run("pnpm", ["--filter", "@pil/database", "seed"], {
        cwd: repoRoot,
        env: { ...env, DATABASE_URL: databaseUrl },
      });
    }
    if (exitCode === 0) {
      exitCode = await run("pnpm", testArgs, { cwd: apiDir, shell: true, env: { ...env, DATABASE_URL: databaseUrl } });
    }
  } finally {
    await pg.stop().catch(() => {});
    await rm(databaseDir, { recursive: true, force: true }).catch(() => {});
  }
  // Let Node drain asynchronous exit hooks after PostgreSQL and its temp files are cleaned up.
  process.exitCode = exitCode;
}

await main();
