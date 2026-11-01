import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "sqlite",
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    url: process.env.AIGL_DB_PATH ?? "./data/local/aigl.sqlite",
  },
  strict: true,
  verbose: true,
});
