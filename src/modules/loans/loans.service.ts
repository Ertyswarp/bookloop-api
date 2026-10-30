import { Prisma } from "@prisma/client";
import { prisma } from "../../config/prisma";
import type { CreateLoanInput } from "./loans.schema";
import {
  runSerializableTransaction,
  TransactionConflictError,
} from "../../utils/transaction";

type LoanErrorCode =
  | "BOOK_NOT_AVAILABLE"
  | "CANNOT_BORROW_OWN_BOOK"
  | "LOAN_ALREADY_REQUESTED"
  | "LOAN_NOT_FOUND"
  | "FORBIDDEN"
  | "INVALID_LOAN_STATUS"
  | "BOOK_CONFLICT";

export class LoanError extends Error {
  constructor(public readonly code: LoanErrorCode) {
    super(code);
    this.name = "LoanError";
  }
}

const loanInclude = {
  book: {
    select: {
      id: true,
      title: true,
      author: true,
    },
  },
  borrower: {
    select: {
      id: true,
      name: true,
    },
  },
  lender: {
    select: {
      id: true,
      name: true,
    },
  },
} satisfies Prisma.LoanInclude;

// Retry serializable transaction conflicts.
async function runTransaction<T>(
  action: (
    tx: Prisma.TransactionClient
  ) => Promise<T>
): Promise<T> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.$transaction(action, {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2034" &&
        attempt < 2
      ) {
        continue;
      }

      throw error;
    }
  }

  throw new LoanError("BOOK_CONFLICT");
}

export async function requestLoan(
  borrowerId: string,
  data: CreateLoanInput
) {
  return runSerializableTransaction(async (tx) => {
    const book = await tx.book.findUnique({
      where: { id: data.bookId },
      include: {
        owner: {
          select: {
            isSuspended: true,
            deletedAt: true,
          },
        },
      },
    });

    if (
      !book ||
      book.status !== "AVAILABLE" ||
      book.owner.isSuspended ||
      book.owner.deletedAt !== null
    ) {
      throw new LoanError("BOOK_NOT_AVAILABLE");
    }

    if (book.ownerId === borrowerId) {
      throw new LoanError("CANNOT_BORROW_OWN_BOOK");
    }

    const existing = await tx.loan.findFirst({
      where: {
        bookId: book.id,
        borrowerId,
        status: {
          in: ["REQUESTED", "ACCEPTED", "ONGOING"],
        },
      },
    });

    if (existing) {
      throw new LoanError("LOAN_ALREADY_REQUESTED");
    }

    return tx.loan.create({
      data: {
        bookId: book.id,
        borrowerId,
        lenderId: book.ownerId,
        message: data.message,
        status: "REQUESTED",
      },
      include: loanInclude,
    });
  });
}

export async function getMyLoans(userId: string) {
  return prisma.loan.findMany({
    where: {
      OR: [
        { borrowerId: userId },
        { lenderId: userId },
      ],
    },
    include: loanInclude,
    orderBy: { requestDate: "desc" },
  });
}

export async function acceptLoan(
  loanId: string,
  userId: string
) {
  return runSerializableTransaction(async (tx) => {
    const loan = await tx.loan.findUnique({
      where: { id: loanId },
    });

    if (!loan) {
      throw new LoanError("LOAN_NOT_FOUND");
    }

    if (loan.lenderId !== userId) {
      throw new LoanError("FORBIDDEN");
    }

    if (loan.status !== "REQUESTED") {
      throw new LoanError("INVALID_LOAN_STATUS");
    }

    const reserved = await tx.book.updateMany({
      where: {
        id: loan.bookId,
        ownerId: userId,
        status: "AVAILABLE",
      },
      data: { status: "LOANED" },
    });

    if (reserved.count !== 1) {
      throw new LoanError("BOOK_NOT_AVAILABLE");
    }

    const updated = await tx.loan.updateMany({
      where: {
        id: loanId,
        status: "REQUESTED",
      },
      data: { status: "ACCEPTED" },
    });

    if (updated.count !== 1) {
      throw new LoanError("BOOK_CONFLICT");
    }

    // Other pending requests cannot proceed.
    await tx.loan.updateMany({
      where: {
        bookId: loan.bookId,
        id: { not: loanId },
        status: "REQUESTED",
      },
      data: { status: "REJECTED" },
    });

    return tx.loan.findUniqueOrThrow({
      where: { id: loanId },
      include: loanInclude,
    });
  });
}

export async function rejectLoan(
  loanId: string,
  userId: string
) {
  return changeRequestedStatus(
    loanId,
    userId,
    "REJECTED",
    "lender"
  );
}

export async function cancelLoan(
  loanId: string,
  userId: string
) {
  return changeRequestedStatus(
    loanId,
    userId,
    "CANCELLED",
    "borrower"
  );
}

async function changeRequestedStatus(
  loanId: string,
  userId: string,
  nextStatus: "REJECTED" | "CANCELLED",
  actor: "borrower" | "lender"
) {
  return runSerializableTransaction(async (tx) => {
    const loan = await tx.loan.findUnique({
      where: { id: loanId },
    });

    if (!loan) {
      throw new LoanError("LOAN_NOT_FOUND");
    }

    const allowedUserId =
      actor === "lender" ? loan.lenderId : loan.borrowerId;

    if (allowedUserId !== userId) {
      throw new LoanError("FORBIDDEN");
    }

    if (loan.status !== "REQUESTED") {
      throw new LoanError("INVALID_LOAN_STATUS");
    }

    const updated = await tx.loan.updateMany({
      where: {
        id: loanId,
        status: "REQUESTED",
      },
      data: { status: nextStatus },
    });

    if (updated.count !== 1) {
      throw new LoanError("BOOK_CONFLICT");
    }

    return tx.loan.findUniqueOrThrow({
      where: { id: loanId },
      include: loanInclude,
    });
  });
}

export async function startLoan(
  loanId: string,
  userId: string
) {
  return runSerializableTransaction(async (tx) => {
    const loan = await tx.loan.findUnique({
      where: { id: loanId },
    });

    if (!loan) {
      throw new LoanError("LOAN_NOT_FOUND");
    }

    if (loan.lenderId !== userId) {
      throw new LoanError("FORBIDDEN");
    }

    if (loan.status !== "ACCEPTED") {
      throw new LoanError("INVALID_LOAN_STATUS");
    }

    const updated = await tx.loan.updateMany({
      where: {
        id: loanId,
        status: "ACCEPTED",
      },
      data: {
        status: "ONGOING",
        startDate: new Date(),
      },
    });

    if (updated.count !== 1) {
      throw new LoanError("BOOK_CONFLICT");
    }

    return tx.loan.findUniqueOrThrow({
      where: { id: loanId },
      include: loanInclude,
    });
  });
}

export async function returnLoan(
  loanId: string,
  userId: string
) {
  return runSerializableTransaction(async (tx) => {
    const loan = await tx.loan.findUnique({
      where: { id: loanId },
    });

    if (!loan) {
      throw new LoanError("LOAN_NOT_FOUND");
    }

    if (loan.lenderId !== userId) {
      throw new LoanError("FORBIDDEN");
    }

    if (loan.status !== "ONGOING") {
      throw new LoanError("INVALID_LOAN_STATUS");
    }

    const updated = await tx.loan.updateMany({
      where: {
        id: loanId,
        status: "ONGOING",
      },
      data: {
        status: "RETURNED",
        returnDate: new Date(),
      },
    });

    if (updated.count !== 1) {
      throw new LoanError("BOOK_CONFLICT");
    }

    const released = await tx.book.updateMany({
      where: {
        id: loan.bookId,
        status: "LOANED",
      },
      data: { status: "AVAILABLE" },
    });

    if (released.count !== 1) {
      throw new LoanError("BOOK_CONFLICT");
    }

    return tx.loan.findUniqueOrThrow({
      where: { id: loanId },
      include: loanInclude,
    });
  });
}



export async function getLoanContact(
  loanId: string,
  userId: string
) {
  const loan = await prisma.loan.findUnique({
    where: { id: loanId },
    select: {
      borrowerId: true,
      lenderId: true,
      status: true,
      borrower: {
        select: {
          id: true,
          name: true,
          phoneNumber: true,
          sharePhoneWithLoans: true,
        },
      },
      lender: {
        select: {
          id: true,
          name: true,
          phoneNumber: true,
          sharePhoneWithLoans: true,
        },
      },
    },
  });

  if (!loan) {
    throw new LoanError("LOAN_NOT_FOUND");
  }

  if (
    loan.borrowerId !== userId &&
    loan.lenderId !== userId
  ) {
    throw new LoanError("FORBIDDEN");
  }

  if (
    loan.status !== "ACCEPTED" &&
    loan.status !== "ONGOING"
  ) {
    throw new LoanError("INVALID_LOAN_STATUS");
  }

  const otherUser =
    userId === loan.borrowerId
      ? loan.lender
      : loan.borrower;

  return {
    name: otherUser.name,
    phoneNumber:
      otherUser.sharePhoneWithLoans
        ? otherUser.phoneNumber
        : null,
  };
}