import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "drizzle-kit";

// Load .env.local when running drizzle-kit CLI locally (Node does not auto-load .env.local)
const envLocalPath = path.resolve(process.cwd(), ".env.local");
if (
  fs.existsSync(envLocalPath) &&
  typeof process.loadEnvFile === "function"
) {
  process.loadEnvFile(envLocalPath);
}

const databaseUrl =
  process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || "";

export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/db/schema/*.ts",
  out: "./drizzle",
  dbCredentials: {
    url: databaseUrl,
  },
  verbose: true,
  strict: true,
});
