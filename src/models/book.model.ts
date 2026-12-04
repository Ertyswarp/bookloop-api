import {
  Schema,
  model,
  type HydratedDocument,
  type Model,
  type Types,
} from "mongoose";
import { jsonOptions } from "./json.js";
import type { AnyQuery } from "./query.js";
import { containsIgnoreCase, equalsIgnoreCase } from "../utils/text.js";

export const BOOK_STATUSES = ["AVAILABLE", "LOANED", "HIDDEN"] as const;
export type BookStatus = (typeof BOOK_STATUSES)[number];

export interface IBook {
  ownerId: Types.ObjectId;
  title: string;
  author: string;
  genre: string | null;
  condition: string;
  photoUrl: string | null;
  status: BookStatus;
  createdAt: Date;
  updatedAt: Date;
}

export type BookDocument = HydratedDocument<IBook>;

export interface BookQueryHelpers {
  /** Livres proposés au prêt (ni prêtés, ni masqués). */
  available<Q extends AnyQuery>(this: Q): Q;
  /** Titre ou auteur contenant le texte ; sans effet si vide. */
  matching<Q extends AnyQuery>(this: Q, text?: string): Q;
  /** Genre exact, sans tenir compte de la casse ; sans effet si vide. */
  ofGenre<Q extends AnyQuery>(this: Q, genre?: string): Q;
  /** Livres appartenant à l'un de ces propriétaires. */
  ownedBy<Q extends AnyQuery>(this: Q, ownerIds: ReadonlyArray<Types.ObjectId | string>): Q;
}

export type BookModel = Model<IBook, BookQueryHelpers>;

const bookSchema = new Schema<IBook, BookModel, object, BookQueryHelpers>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    author: { type: String, required: true, trim: true, maxlength: 150 },
    genre: { type: String, trim: true, default: null },
    condition: { type: String, required: true, trim: true, maxlength: 100 },
    photoUrl: { type: String, default: null },
    status: { type: String, enum: BOOK_STATUSES, default: "AVAILABLE", index: true },
  },
  {
    timestamps: true,
    toJSON: jsonOptions(),
  }
);

bookSchema.index({ status: 1, createdAt: -1 });

// Propriétaire du livre, chargé à la demande avec .populate("owner").
bookSchema.virtual("owner", {
  ref: "User",
  localField: "ownerId",
  foreignField: "_id",
  justOne: true,
});

// --- Middleware : un champ facultatif vide est stocké comme null. ---
bookSchema.pre("validate", function () {
  if (!this.genre?.trim()) this.genre = null;
  if (!this.photoUrl?.trim()) this.photoUrl = null;
});

// --- Query helpers ---
bookSchema.query.available = function <Q extends AnyQuery>(this: Q) {
  return this.where({ status: "AVAILABLE" });
};

bookSchema.query.matching = function <Q extends AnyQuery>(this: Q, text?: string) {
  if (!text?.trim()) return this;

  const pattern = containsIgnoreCase(text);
  return this.where({ $or: [{ title: pattern }, { author: pattern }] });
};

bookSchema.query.ofGenre = function <Q extends AnyQuery>(this: Q, genre?: string) {
  return genre?.trim() ? this.where({ genre: equalsIgnoreCase(genre) }) : this;
};

bookSchema.query.ownedBy = function <Q extends AnyQuery>(
  this: Q,
  ownerIds: ReadonlyArray<Types.ObjectId | string>
) {
  return this.where({ ownerId: { $in: [...ownerIds] } });
};

export const Book = model<IBook, BookModel>("Book", bookSchema, "books");
