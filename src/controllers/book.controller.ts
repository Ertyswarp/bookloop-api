import type { Request, Response } from "express";
import type { Types } from "mongoose";
import { Book } from "../models/book.model.js";
import { Loan } from "../models/loan.model.js";
import { Report } from "../models/report.model.js";
import { ACTIVE_USER_FILTER, PUBLIC_USER_FIELDS, User } from "../models/user.model.js";
import {
  bookSearchSchema,
  createBookSchema,
  updateBookSchema,
} from "../validators/index.js";
import {
  conflict,
  forbidden,
  notFound,
  parse,
  requireObjectId,
} from "../utils/httpError.js";
import { uniqueSortedValues } from "../utils/text.js";

const currentUserId = (res: Response) => res.locals.user.id as string;

/** Propriétaires actifs, éventuellement filtrés par ville (proximité). */
async function activeOwnerIds(city?: string): Promise<Types.ObjectId[]> {
  return User.find().active().inCity(city).distinct("_id");
}

/** GET /api/books?query=&genre=&location= — catalogue des livres disponibles. */
export async function listBooks(req: Request, res: Response) {
  const filters = parse(bookSearchSchema, req.query);
  const ownerIds = await activeOwnerIds(filters.location);

  const books = await Book.find()
    .available()
    .matching(filters.query)
    .ofGenre(filters.genre)
    .ownedBy(ownerIds)
    .sort({ createdAt: -1 })
    .populate({ path: "owner", select: PUBLIC_USER_FIELDS });

  res.status(200).json({ books });
}

/** GET /api/books/filters — genres et villes proposés dans le catalogue. */
export async function listBookFilters(_req: Request, res: Response) {
  const books = await Book.find()
    .available()
    .ownedBy(await activeOwnerIds())
    .select("genre ownerId")
    .lean();

  const owners = await User.find({ _id: { $in: books.map((book) => book.ownerId) } })
    .select("location")
    .lean();

  res.status(200).json({
    filters: {
      genres: uniqueSortedValues(books.map((book) => book.genre)),
      cities: uniqueSortedValues(owners.map((owner) => owner.location)),
    },
  });
}

/** GET /api/books/:id — fiche d'un livre disponible. */
export async function getBook(req: Request, res: Response) {
  const id = requireObjectId(req.params.id, "INVALID_BOOK_ID");

  const book = await Book.findById(id).available();

  if (!book || !(await User.exists({ _id: book.ownerId, ...ACTIVE_USER_FILTER }))) {
    throw notFound("BOOK_NOT_FOUND");
  }

  await book.populate({ path: "owner", select: PUBLIC_USER_FIELDS });

  res.status(200).json({ book });
}

/** GET /api/books/mine — catalogue personnel. */
export async function listMyBooks(_req: Request, res: Response) {
  const books = await Book.find({ ownerId: currentUserId(res) }).sort({ createdAt: -1 });

  res.status(200).json({ books });
}

/** POST /api/books */
export async function createBook(req: Request, res: Response) {
  const data = parse(createBookSchema, req.body);

  const book = await Book.create({
    ...data,
    ownerId: currentUserId(res),
    status: "AVAILABLE",
  });

  res.status(201).json({ book });
}

/** PUT / PATCH /api/books/:id — impossible tant qu'un prêt est en cours. */
export async function updateBook(req: Request, res: Response) {
  const id = requireObjectId(req.params.id, "INVALID_BOOK_ID");
  const data = parse(updateBookSchema, req.body);
  const ownerId = currentUserId(res);

  const book = await Book.findById(id);

  if (!book) throw notFound("BOOK_NOT_FOUND");
  if (!book.ownerId.equals(ownerId)) throw forbidden();

  if (book.status === "LOANED" || (await Loan.exists({ bookId: book._id, isActive: true }))) {
    throw conflict("BOOK_HAS_ACTIVE_LOAN");
  }

  const updated = await Book.findOneAndUpdate(
    { _id: id, ownerId, status: { $ne: "LOANED" } },
    data,
    { returnDocument: "after", runValidators: true }
  );

  if (!updated) throw conflict("BOOK_CONFLICT");

  res.status(200).json({ book: updated });
}

/** DELETE /api/books/:id — un livre qui a un historique ne peut pas être supprimé. */
export async function deleteBook(req: Request, res: Response) {
  const id = requireObjectId(req.params.id, "INVALID_BOOK_ID");
  const ownerId = currentUserId(res);

  const book = await Book.findById(id);

  if (!book) throw notFound("BOOK_NOT_FOUND");
  if (!book.ownerId.equals(ownerId)) throw forbidden();

  const [hasLoans, hasReports] = await Promise.all([
    Loan.exists({ bookId: book._id }),
    Report.exists({ targetBookId: book._id }),
  ]);

  if (hasLoans || hasReports) throw conflict("BOOK_HAS_HISTORY");

  await Book.deleteOne({ _id: book._id, ownerId });

  res.status(204).send();
}
