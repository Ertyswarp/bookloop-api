import { prisma } from "../../config/prisma";
import type {
  CreateBookInput,
  UpdateBookInput,
} from "./books.schema";
import { runSerializableTransaction } from "../../utils/transaction";

export async function createBook(
  ownerId: string,
  data: CreateBookInput
) {
  return prisma.book.create({
    data: {
      ...data,
      ownerId,
      status: "AVAILABLE",
    },
  });
}

export async function getAllBooks() {
  return prisma.book.findMany({
    where: {
      status: "AVAILABLE",
      owner: {
        isSuspended: false,
        deletedAt: null,
      },
    },
    include: {
      owner: {
        select: {
          id: true,
          name: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });
}

export async function getBookById(id: string) {
  return prisma.book.findFirst({
    where: {
      id,
      status: "AVAILABLE",
      owner: {
        isSuspended: false,
        deletedAt: null,
      },
    },
    include: {
      owner: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });
}

export async function getMyBooks(ownerId: string) {
  return prisma.book.findMany({
    where: { ownerId },
    orderBy: {
      createdAt: "desc",
    },
  });
}

export async function updateBook(
  id: string,
  ownerId: string,
  data: UpdateBookInput
) {
  return runSerializableTransaction(async (tx) => {
    const book = await tx.book.findUnique({
      where: { id },
      include: {
        loans: {
          where: {
            status: {
              in: ["REQUESTED", "ACCEPTED", "ONGOING"],
            },
          },
          select: { id: true },
          take: 1,
        },
      },
    });

    if (!book) {
      return { error: "BOOK_NOT_FOUND" as const };
    }

    if (book.ownerId !== ownerId) {
      return { error: "FORBIDDEN" as const };
    }

    if (book.loans.length > 0 || book.status === "LOANED") {
      return { error: "BOOK_HAS_ACTIVE_LOAN" as const };
    }

    const result = await tx.book.updateMany({
      where: {
        id,
        ownerId,
        status: { not: "LOANED" },
      },
      data,
    });

    if (result.count === 0) {
      return { error: "BOOK_CONFLICT" as const };
    }

    const updatedBook = await tx.book.findUniqueOrThrow({
      where: { id },
    });

    return { book: updatedBook };
  });
}

export async function deleteBook(
  id: string,
  ownerId: string
) {
  return runSerializableTransaction(async (tx) => {
    const book = await tx.book.findUnique({
      where: { id },
      include: {
        _count: {
          select: {
            loans: true,
            reports: true,
          },
        },
      },
    });

    if (!book) {
      return { error: "BOOK_NOT_FOUND" as const };
    }

    if (book.ownerId !== ownerId) {
      return { error: "FORBIDDEN" as const };
    }

    if (book._count.loans > 0 || book._count.reports > 0) {
      return { error: "BOOK_HAS_HISTORY" as const };
    }

    await tx.book.delete({
      where: { id, ownerId },
    });

    return { success: true as const };
  });
}