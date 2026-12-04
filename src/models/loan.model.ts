import {
  Schema,
  model,
  type HydratedDocument,
  type Model,
  type Types,
  type UpdateQuery,
} from "mongoose";
import { jsonOptions } from "./json.js";
import type { AnyQuery } from "./query.js";
import { PUBLIC_USER_FIELDS } from "./user.model.js";
import {
  LOAN_STATUSES,
  isActiveLoanStatus,
  type LoanStatus,
} from "../utils/loanRules.js";

export interface ILoan {
  bookId: Types.ObjectId;
  borrowerId: Types.ObjectId;
  lenderId: Types.ObjectId;
  message: string | null;
  requestDate: Date;
  startDate: Date | null;
  dueDate: Date | null;
  returnDate: Date | null;
  borrowerConfirmed: boolean;
  lenderConfirmed: boolean;
  reminderSentAt: Date | null;
  status: LoanStatus;
  /** Calculé par le middleware à partir du statut : REQUESTED, ACCEPTED ou ONGOING. */
  isActive: boolean;
}

export type LoanDocument = HydratedDocument<ILoan>;

export interface LoanQueryHelpers {
  /** Prêts où l'utilisateur est emprunteur ou prêteur. */
  involving<Q extends AnyQuery>(this: Q, userId: Types.ObjectId | string): Q;
  /** Prêts en attente, acceptés ou en cours. */
  active<Q extends AnyQuery>(this: Q): Q;
}

export type LoanModel = Model<ILoan, LoanQueryHelpers>;

const loanSchema = new Schema<ILoan, LoanModel, object, LoanQueryHelpers>(
  {
    bookId: { type: Schema.Types.ObjectId, ref: "Book", required: true, index: true },
    borrowerId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    lenderId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    message: { type: String, trim: true, maxlength: 500, default: null },
    requestDate: { type: Date, default: Date.now },
    startDate: { type: Date, default: null },
    dueDate: { type: Date, default: null },
    returnDate: { type: Date, default: null },
    borrowerConfirmed: { type: Boolean, default: false },
    lenderConfirmed: { type: Boolean, default: false },
    reminderSentAt: { type: Date, default: null },
    status: { type: String, enum: LOAN_STATUSES, default: "REQUESTED", index: true },
    isActive: { type: Boolean, default: true },
  },
  {
    toJSON: jsonOptions(["isActive"]),
  }
);

// Un emprunteur ne peut avoir qu'une demande active par livre.
// L'index unique partiel rend la règle sûre même sous requêtes concurrentes.
loanSchema.index(
  { bookId: 1, borrowerId: 1 },
  {
    unique: true,
    partialFilterExpression: { isActive: true },
    name: "one_active_loan_per_borrower_and_book",
  }
);

loanSchema.index({ status: 1, dueDate: 1 });

loanSchema.virtual("book", { ref: "Book", localField: "bookId", foreignField: "_id", justOne: true });
loanSchema.virtual("borrower", { ref: "User", localField: "borrowerId", foreignField: "_id", justOne: true });
loanSchema.virtual("lender", { ref: "User", localField: "lenderId", foreignField: "_id", justOne: true });

// --- Middleware : `isActive` suit toujours le statut. ---
// Sur un document (create / save)…
loanSchema.pre("validate", function () {
  this.isActive = isActiveLoanStatus(this.status);
});

// …et sur les mises à jour directes (updateOne, updateMany, findOneAndUpdate).
loanSchema.pre(["updateOne", "updateMany", "findOneAndUpdate"], function () {
  const update = this.getUpdate() as UpdateQuery<ILoan> | null;

  if (!update || Array.isArray(update)) return;

  const status = (update.$set?.status ?? update.status) as LoanStatus | undefined;

  if (status) {
    this.set({ isActive: isActiveLoanStatus(status) });
  }
});

// --- Query helpers ---
loanSchema.query.involving = function <Q extends AnyQuery>(this: Q, userId: Types.ObjectId | string) {
  return this.where({ $or: [{ borrowerId: userId }, { lenderId: userId }] });
};

loanSchema.query.active = function <Q extends AnyQuery>(this: Q) {
  return this.where({ isActive: true });
};

/** Ce que les réponses de l'API renvoient d'un prêt (comme avant la migration). */
export const LOAN_POPULATE = [
  { path: "book", select: "title author" },
  { path: "borrower", select: PUBLIC_USER_FIELDS },
  { path: "lender", select: PUBLIC_USER_FIELDS },
];

export const Loan = model<ILoan, LoanModel>("Loan", loanSchema, "loans");
