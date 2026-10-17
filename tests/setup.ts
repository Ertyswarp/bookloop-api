
import { config } from "dotenv";

if (process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL is already defined. Remove it before running tests."
  );
}

const result = config({
  path: ".env.test",
  override: true,
  quiet: true,
});

if (result.error) {
  throw new Error("Cannot load .env.test");
}

const databaseUrl = process.env.DATABASE_URL;

if (!databaseUrl) {
  throw new Error("DATABASE_URL is missing in .env.test");
}

const url = new URL(databaseUrl);

if (
  url.protocol !== "postgresql:" &&
  url.protocol !== "postgres:"
) {
  throw new Error("Tests require PostgreSQL");
}

if (
  !["localhost", "127.0.0.1"].includes(url.hostname) ||
  url.pathname !== "/bookloop_test"
) {
  throw new Error(
    "Unsafe test database! Expected local bookloop_test."
  );
}

if (!process.env.JWT_SECRET ||
    process.env.JWT_SECRET.length < 32) {
  throw new Error("A test JWT_SECRET of at least 32 characters is required");
}