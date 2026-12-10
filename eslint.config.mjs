import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Fictional repositories the repository scanner reads as data (never built or run).
    "tests/fixtures/repos/**",
    // The detection benchmark's fictional repositories and pull-request trees (docs/BENCHMARK.md), read as data the same way.
    "tests/benchmarks/repos/**",
    "tests/benchmarks/prs/**",
    // Local user data (databases, matters, a matter's cached GitHub clones) before npm run data:relocate; never source.
    "data/local/**",
    // Vendored Liquid Glass UI (MIT, bilalgursen/liquid-glass), copied verbatim
    // except the local software-renderer check (softwareRendered in engine.ts, also used by
    // glass-gather.ts, glass-sweep.ts and glass-wave-renderer.ts; keep it when refreshing from upstream).
    "components/liquid-glass/**",
  ]),
]);

export default eslintConfig;
