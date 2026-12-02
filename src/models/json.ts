/**
 * Sérialisation JSON commune à tous les modèles.
 *
 * - `_id` devient `id` (chaîne), comme avant la migration : le front ne change pas ;
 * - `__v` disparaît ;
 * - les virtuals peuplés (owner, book, borrower…) sont inclus quand ils sont chargés.
 */
export function jsonOptions(hidden: string[] = []) {
  return {
    virtuals: true,
    versionKey: false,
    transform: (_doc: unknown, ret: Record<string, unknown>) => {
      delete ret._id;

      for (const field of hidden) {
        delete ret[field];
      }

      return ret;
    },
  };
}
