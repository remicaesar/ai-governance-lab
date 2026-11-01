import type { NextConfig } from "next";

// Cache Components is deliberately not enabled: every page reads the local
// SQLite database per request, so pages are rendered dynamically.
const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
