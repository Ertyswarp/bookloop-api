import type {
  Request,
  Response,
  NextFunction,
} from "express";

import { Prisma } from "@prisma/client";
import { TransactionConflictError } from "../utils/transaction";

export function transactionErrorMiddleware(
  error: unknown,
  _req: Request,
  res: Response,
  next: NextFunction
): void {
  if (error instanceof TransactionConflictError) {
    res.status(409).json({
      error: "TRANSACTION_CONFLICT",
    });
    return;
  }

  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2003"
  ) {
    res.status(409).json({
      error: "RESOURCE_HAS_REFERENCES",
    });
    return;
  }

  next(error);
}