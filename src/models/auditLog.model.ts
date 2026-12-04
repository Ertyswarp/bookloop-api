import { Schema, model, type Types } from "mongoose";
import { jsonOptions } from "./json.js";

export const AUDIT_ACTIONS = [
  "ACCOUNT_CREATED",
  "ACCOUNT_DELETED",
  "ACCOUNT_SUSPENDED",
  "ACCOUNT_REACTIVATED",
  "REPORT_CREATED",
  "REPORT_RESOLVED",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface IAuditLog {
  actorId: Types.ObjectId | null;
  action: AuditAction;
  entity: "User" | "Report";
  entityId: string;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    actorId: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
    action: { type: String, enum: AUDIT_ACTIONS, required: true },
    entity: { type: String, enum: ["User", "Report"], required: true },
    entityId: { type: String, required: true, index: true },
  },
  {
    // Un journal d'audit ne se modifie pas : seule la date de création compte.
    timestamps: { createdAt: true, updatedAt: false },
    toJSON: jsonOptions(),
  }
);

auditLogSchema.index({ createdAt: -1 });

auditLogSchema.virtual("actor", { ref: "User", localField: "actorId", foreignField: "_id", justOne: true });

export const AuditLog = model<IAuditLog>("AuditLog", auditLogSchema, "audit_logs");
