import { defineConfig } from "vitest/config";

const withDatabase = {
  environment: "node" as const,
  setupFiles: ["./tests/integration/setup.ts"],
  fileParallelism: false,
  testTimeout: 15000,
  hookTimeout: 30000,
};

export default defineConfig({
  test: {
    environment: "node",
    // Couverture (cours : @vitest/coverage-v8, seuils de qualité à 80 %).
    coverage: {
      provider: "v8",
      all: true,
      include: ["src/**/*.ts"],
      // Points d'entrée lancés à la main, pas par les tests.
      exclude: ["src/server.ts", "src/db/seed.ts"],
      reporter: ["text", "html", "json-summary"],
      thresholds: {
        lines: 80,
        functions: 80,
        statements: 80,
        branches: 70,
      },
    },
    projects: [
      {
        // Tests unitaires : fonctions pures, schémas Zod et Mongoose, sans base ni HTTP.
        test: { name: "unit", include: ["tests/unit/**/*.test.ts"], environment: "node" },
      },
      {
        // Tests d'intégration : un module à la fois, HTTP (Supertest) jusqu'à MongoDB.
        test: { name: "integration", include: ["tests/integration/**/*.test.ts"], ...withDatabase },
      },
      {
        // Tests de bout en bout : parcours complets d'utilisateurs à travers toute l'API.
        test: { name: "e2e", include: ["tests/e2e/**/*.test.ts"], ...withDatabase },
      },
    ],
  },
});
