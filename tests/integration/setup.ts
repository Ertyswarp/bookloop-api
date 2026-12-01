/**
 * Préparation commune aux tests d'intégration (Express + contrôleurs + Mongoose + MongoDB).
 *
 * - charge .env.test (jamais .env) ;
 * - refuse toute base dont le nom ne finit pas par « _test » : les tests vident la base ;
 * - avant chaque fichier : connexion, collections vidées, index (uniques) créés ;
 * - après chaque fichier : déconnexion.
 */
import { config } from "dotenv";
import mongoose from "mongoose";
import { afterAll, beforeAll } from "vitest";
import { connectToDb, disconnectFromDb } from "../../src/db/mongo";
import "../../src/models";

const loaded = config({ path: ".env.test", override: true, quiet: true });

if (loaded.error) {
  throw new Error("Cannot load .env.test (see README, section Tests)");
}

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  throw new Error("A test JWT_SECRET of at least 32 characters is required");
}

beforeAll(async () => {
  const dbName = await connectToDb(process.env.MONGO_URI, { silent: true });

  if (!dbName.endsWith("_test")) {
    await disconnectFromDb();
    throw new Error(`Unsafe test database "${dbName}": its name must end with "_test".`);
  }

  for (const model of Object.values(mongoose.models)) {
    await model.deleteMany({});
    await model.createIndexes();
  }
});

afterAll(async () => {
  await disconnectFromDb();
});
