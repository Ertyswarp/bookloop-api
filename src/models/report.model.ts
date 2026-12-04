import {
  Schema,
  model,
  type HydratedDocument,
  type Model,
  type Types,
} from "mongoose";
import { jsonOptions } from "./json.js";
import type { AnyQuery } from "./query.js";

export const REPORT_STATUSES = ["OPEN", "RESOLVED"] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export interface IReport {
  reporterId: Types.ObjectId;
  targetUserId: Types.ObjectId | null;
  targetBookId: Types.ObjectId | null;
  loanId: Types.ObjectId | null;
  reason: string;
  status: ReportStatus;
  resolvedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export type ReportDocument = HydratedDocument<IReport>;

export interface ReportQueryHelpers {
  withStatus<Q extends AnyQuery>(this: Q, status?: ReportStatus): Q;
}

export type ReportModel = Model<IReport, ReportQueryHelpers>;

const reportSchema = new Schema<IReport, ReportModel, object, ReportQueryHelpers>(
  {
    reporterId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    targetUserId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    targetBookId: { type: Schema.Types.ObjectId, ref: "Book", default: null },
    loanId: { type: Schema.Types.ObjectId, ref: "Loan", default: null },
    reason: { type: String, required: true, trim: true, minlength: 5, maxlength: 1000 },
    status: { type: String, enum: REPORT_STATUSES, default: "OPEN", index: true },
    resolvedAt: { type: Date, default: null },
  },
  {
    timestamps: true,
    toJSON: jsonOptions(),
  }
);

reportSchema.virtual("reporter", { ref: "User", localField: "reporterId", foreignField: "_id", justOne: true });
reportSchema.virtual("targetUser", { ref: "User", localField: "targetUserId", foreignField: "_id", justOne: true });
reportSchema.virtual("targetBook", { ref: "Book", localField: "targetBookId", foreignField: "_id", justOne: true });
reportSchema.virtual("loan", { ref: "Loan", localField: "loanId", foreignField: "_id", justOne: true });

// --- Middleware : un signalement doit viser au moins un utilisateur, un livre ou un prêt. ---
reportSchema.pre("validate", function () {
  if (!this.targetUserId && !this.targetBookId && !this.loanId) {
    this.invalidate("targetUserId", "A report needs a target user, book or loan");
  }
});

reportSchema.query.withStatus = function <Q extends AnyQuery>(this: Q, status?: ReportStatus) {
  return status ? this.where({ status }) : this;
};

export const Report = model<IReport, ReportModel>("Report", reportSchema, "reports");
