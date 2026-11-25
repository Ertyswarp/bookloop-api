import type { Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "../config/prisma";

type Client = PrismaClient | Prisma.TransactionClient;

export type AuditAction =
  | "ACCOUNT_CREATED"
  | "ACCOUNT_DELETED"
  | "ACCOUNT_SUSPENDED"
  | "ACCOUNT_REACTIVATED"
  | "REPORT_CREATED"
  | "REPORT_RESOLVED";

export interface AuditEntry {
  actorId: string | null;
  action: AuditAction;
  entity: "User" | "Report";
  entityId: string;
}

/**
 * Journal d'audit des actions sensibles (SRS 7.1).
 * Accepte un client de transaction pour être atomique avec l'action auditée.
 */
export async function logAudit(
  entry: AuditEntry,
  client: Client = prisma
) {
  await client.auditLog.create({ data: entry });
}
