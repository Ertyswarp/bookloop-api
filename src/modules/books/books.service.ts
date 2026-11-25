import { prisma } from "../../config/prisma";
import { Prisma } from "@prisma/client";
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


export interface BookSearchFilters {
  query?: string;
  genre?: string;
  location?: string;
}

export async function getAllBooks(
  filters: BookSearchFilters = {}
) {
  const where: Prisma.BookWhereInput = {
    status: "AVAILABLE",

    owner: {
      isSuspended: false,
      deletedAt: null,

      ...(filters.location
        ? {
            location: {
              equals: filters.location,
              mode: Prisma.QueryMode.insensitive,
            },
          }
        : {}),
    },

    ...(filters.query
      ? {
          OR: [
            {
              title: {
                contains: filters.query,
                mode: Prisma.QueryMode.insensitive,
              },
            },
            {
              author: {
                contains: filters.query,
                mode: Prisma.QueryMode.insensitive,
              },
            },
          ],
        }
      : {}),

    ...(filters.genre
      ? {
          genre: {
            equals: filters.genre,
            mode: Prisma.QueryMode.insensitive,
          },
        }
      : {}),
  };

  return prisma.book.findMany({
    where,
    include: {
      owner: {
        select: {
          id: true,
          name: true,
          location: true,
          ratingAvg: true,
        },
      },
    },
    orderBy: {
      createdAt: "desc",
    },
  });
}



export async function getBookFilters() {
  const books = await prisma.book.findMany({
    where: {
      status: "AVAILABLE",
      owner: {
        isSuspended: false,
        deletedAt: null,
      },
    },
    select: {
      genre: true,
      owner: {
        select: {
          location: true,
        },
      },
    },
  });

  const uniqueValues = (values: (string | null)[]) => {
    const result = new Map<string, string>();

    for (const raw of values) {
      const value = raw?.trim();

      if (!value) continue;

      const key = value.toLocaleLowerCase("fr");

      if (!result.has(key)) {
        result.set(key, value);
      }
    }

    return [...result.values()].sort((a, b) =>
      a.localeCompare(b, "fr")
    );
  };

  return {
    genres: uniqueValues(books.map((book) => book.genre)),
    cities: uniqueValues(
      books.map((book) => book.owner.location)
    ),
  };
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
          location: true,
          ratingAvg: true,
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