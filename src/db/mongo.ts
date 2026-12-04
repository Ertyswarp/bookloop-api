import mongoose from "mongoose";

/**
 * Connexion à MongoDB (Atlas en production, conteneur local en développement).
 *
 * MONGODB_URI    : chaîne de connexion (mongodb+srv://… pour Atlas), comme dans le cours ;
 *                  MONGO_URI reste accepté (ancien nom).
 * MONGO_DB_NAME  : nom de base, optionnel ; prioritaire sur celui de l'URI
 */
export async function connectToDb(
  uri = process.env.MONGODB_URI ?? process.env.MONGO_URI,
  { silent = false }: { silent?: boolean } = {}
): Promise<string> {
  if (!uri) {
    throw new Error("MONGODB_URI is not configured");
  }

  const dbName = process.env.MONGO_DB_NAME?.trim() || undefined;

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10_000,
    ...(dbName ? { dbName } : {}),
  });

  const name = mongoose.connection.name;

  if (!silent) {
    console.log("Connected to MongoDB:", name);
  }

  return name;
}

export async function disconnectFromDb(): Promise<void> {
  await mongoose.disconnect();
}

export function isDbConnected(): boolean {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}

export async function pingDb(): Promise<boolean> {
  if (!isDbConnected() || !mongoose.connection.db) {
    return false;
  }

  const result = await mongoose.connection.db.admin().ping();
  return result.ok === 1;
}
