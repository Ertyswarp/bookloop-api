import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";

export class TransactionConflictError extends Error {
  constructor() {
    super("TRANSACTION_CONFLICT");
    this.name = "TransactionConflictError";
  }
}

export async function runSerializableTransaction<T>(
  action: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.$transaction(action, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
        maxWait: 5000,
        timeout: 10000,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034"
      ) {
        if (attempt < 2) {
          continue;
        }

        throw new TransactionConflictError();
      }

      throw error;
    }
  }

  throw new TransactionConflictError();
}