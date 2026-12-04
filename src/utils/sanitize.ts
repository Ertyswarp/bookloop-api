/**
 * Retire d'un objet (récursivement) les clés qui ressemblent à des opérateurs
 * MongoDB : celles qui commencent par « $ » ou contiennent un « . ».
 *
 * Cours, « NoSQL Injection » : `{ "password": { "$ne": null } }` deviendrait sinon
 * une condition toujours vraie dans une requête MongoDB.
 * Renvoie la liste des clés retirées (pour le journal).
 */
export function stripMongoOperators(value: unknown, removed: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) stripMongoOperators(item, removed);
    return removed;
  }

  if (value === null || typeof value !== "object") return removed;

  const record = value as Record<string, unknown>;

  for (const key of Object.keys(record)) {
    if (key.startsWith("$") || key.includes(".")) {
      delete record[key];
      removed.push(key);
    } else {
      stripMongoOperators(record[key], removed);
    }
  }

  return removed;
}
