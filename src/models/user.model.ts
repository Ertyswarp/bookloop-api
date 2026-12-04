import bcrypt from "bcrypt";
import {
  Schema,
  model,
  type HydratedDocument,
  type Model,
} from "mongoose";
import { jsonOptions } from "./json.js";
import type { AnyQuery } from "./query.js";
import { equalsIgnoreCase } from "../utils/text.js";

export const USER_ROLES = ["USER", "ADMIN"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export interface IUser {
  name: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  location: string | null;
  phoneNumber: string | null;
  sharePhoneWithLoans: boolean;
  ratingAvg: number | null;
  isSuspended: boolean;
  deletedAt: Date | null;
  /** Identifiants (jti) des refresh tokens encore valides : un par session, 5 au plus. */
  refreshTokenIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface UserMethods {
  comparePassword(candidate: string): Promise<boolean>;
}

export type UserDocument = HydratedDocument<IUser, UserMethods>;

export interface UserQueryHelpers {
  /** Comptes utilisables : ni suspendus ni supprimés. */
  active<Q extends AnyQuery>(this: Q): Q;
  /** Ville exacte, sans tenir compte de la casse ; sans effet si `city` est vide. */
  inCity<Q extends AnyQuery>(this: Q, city?: string): Q;
}

export type UserModel = Model<IUser, UserQueryHelpers, UserMethods>;

export const BCRYPT_ROUNDS = 12;

/** Champs publics d'un utilisateur, à utiliser dans les `populate`. */
export const PUBLIC_USER_FIELDS = "name location ratingAvg";

/** Un compte utilisable : ni suspendu, ni supprimé. */
export const ACTIVE_USER_FILTER = { isSuspended: false, deletedAt: null } as const;

const userSchema = new Schema<IUser, UserModel, UserMethods, UserQueryHelpers>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    // Jamais renvoyé par défaut : il faut le demander avec .select("+passwordHash").
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: USER_ROLES, default: "USER" },
    location: { type: String, trim: true, default: null },
    phoneNumber: { type: String, default: null },
    sharePhoneWithLoans: { type: Boolean, default: false },
    ratingAvg: { type: Number, default: null },
    isSuspended: { type: Boolean, default: false },
    deletedAt: { type: Date, default: null },
    // Rotation des refresh tokens (cours : JWT expiration & rotation) ; jamais renvoyé.
    refreshTokenIds: { type: [String], default: [], select: false },
  },
  {
    timestamps: true,
    toJSON: jsonOptions(["passwordHash", "password", "refreshTokenIds"]),
  }
);

// --- Middleware : le mot de passe en clair n'est jamais stocké. ---
// `user.password = "…"` le garde en mémoire, et le hook pre("validate")
// le hache avec bcrypt avant la validation (donc avant l'enregistrement).
const pendingPasswords = new WeakMap<object, string>();

userSchema.virtual("password").set(function (this: UserDocument, value: string) {
  pendingPasswords.set(this, value);
});

userSchema.pre("validate", async function () {
  const password = pendingPasswords.get(this);

  if (password !== undefined) {
    this.passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    pendingPasswords.delete(this);
  }
});

userSchema.method("comparePassword", async function (this: UserDocument, candidate: string) {
  // Un compte supprimé n'a plus de hash bcrypt valide : aucune connexion possible.
  if (!this.passwordHash?.startsWith("$2")) return false;

  return bcrypt.compare(candidate, this.passwordHash);
});

// --- Query helpers ---
userSchema.query.active = function <Q extends AnyQuery>(this: Q) {
  return this.where({ ...ACTIVE_USER_FILTER });
};

userSchema.query.inCity = function <Q extends AnyQuery>(this: Q, city?: string) {
  return city?.trim() ? this.where({ location: equalsIgnoreCase(city) }) : this;
};

export const User = model<IUser, UserModel>("User", userSchema, "users");
