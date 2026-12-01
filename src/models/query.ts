import type { Query } from "mongoose";

/**
 * N'importe quelle requête Mongoose. Les query helpers sont génériques sur ce
 * type : `Book.find().available()` garde exactement le type de la requête
 * d'origine (chaînage, .lean(), .populate()…).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyQuery = Query<any, any, any, any, any, any>;
