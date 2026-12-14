import { resolve } from "node:path";
import { config as loadEnv } from "dotenv";

// Indlæs repo-roden .env, så API'et og Prisma CLI deler samme opsætning.
loadEnv({ path: resolve(import.meta.dirname, "../../../.env") });
