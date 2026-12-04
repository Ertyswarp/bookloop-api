import type { Types } from "mongoose";
import { AuditLog, type AuditAction } from "../models/auditLog.model.js";

export interface AuditEntry {
  actorId: Types.ObjectId | string | null;
  action: AuditAction;
  entity: "User" | "Report";
  entityId: Types.ObjectId | string;
}

/** Journal d'audit des actions sensibles (SRS 7.1). */
export async function logAudit(entry: AuditEntry): Promise<void> {
  await AuditLog.create({ ...entry, entityId: String(entry.entityId) });
}
