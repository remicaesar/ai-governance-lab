import type { NextConfig } from "next";

// Cache Components is deliberately not enabled: every page reads the local
// SQLite database per request, so pages are rendered dynamically.
const nextConfig: NextConfig = {
  // Prototype (Gazette & Lens): the dev badge sat on the phone dock of glass jobs.
  devIndicators: false,
  // The call graph's tree-sitter runtime (M11a) loads its WebAssembly from node_modules at run time (lib/repo-scan/callgraph/wasm.ts): keep it out of the server bundle.
  serverExternalPackages: ["better-sqlite3", "@vscode/tree-sitter-wasm"],
  // Evidence uploads into a matter's files/ folder are capped at 10 MB
  // (lib/services/evidence.ts, MAX_UPLOAD_BYTES); leave room for multipart overhead.
  experimental: {
    serverActions: { bodySizeLimit: "11mb" },
  },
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
