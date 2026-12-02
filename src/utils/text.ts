/** Échappe une saisie utilisateur avant de l'utiliser dans une expression régulière MongoDB. */
export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Filtre « égal à, sans tenir compte de la casse » pour MongoDB. */
export function equalsIgnoreCase(value: string) {
  return { $regex: `^${escapeRegex(value.trim())}$`, $options: "i" };
}

/** Filtre « contient, sans tenir compte de la casse » pour MongoDB. */
export function containsIgnoreCase(value: string) {
  return { $regex: escapeRegex(value.trim()), $options: "i" };
}

/**
 * Valeurs uniques (sans tenir compte de la casse), sans vides, triées en français.
 * La première orthographe rencontrée est conservée.
 */
export function uniqueSortedValues(
  values: ReadonlyArray<string | null | undefined>
): string[] {
  const result = new Map<string, string>();

  for (const raw of values) {
    const value = raw?.trim();

    if (!value) continue;

    const key = value.toLocaleLowerCase("fr");

    if (!result.has(key)) {
      result.set(key, value);
    }
  }

  return [...result.values()].sort((a, b) => a.localeCompare(b, "fr"));
}
