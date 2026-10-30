import type { Request, Response, NextFunction } from "express";
import {
  createBookSchema,
  updateBookSchema,
  bookIdSchema,
} from "./books.schema";
import {
  createBook,
  getAllBooks,
  getBookById,
  getMyBooks,
  updateBook,
  deleteBook,
} from "./books.service";

function getAuthenticatedUserId(res: Response): string {
  return res.locals.user.id as string;
}

export async function createBookController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const parsed = createBookSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        details: parsed.error.flatten(),
      });
      return;
    }

    const book = await createBook(
      getAuthenticatedUserId(res),
      parsed.data
    );

    res.status(201).json({ book });
  } catch (error) {
    next(error);
  }
}

export async function getAllBooksController(
  _req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const books = await getAllBooks();
    res.status(200).json({ books });
  } catch (error) {
    next(error);
  }
}

export async function getBookByIdController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const id = req.params.id;

    if (typeof id !== "string") {
      res.status(400).json({ error: "INVALID_BOOK_ID" });
      return;
}

    if (!bookIdSchema.safeParse(id).success) {
      res.status(400).json({ error: "INVALID_BOOK_ID" });
      return;
    }

    const book = await getBookById(id);

    if (!book) {
      res.status(404).json({ error: "BOOK_NOT_FOUND" });
      return;
    }

    res.status(200).json({ book });
  } catch (error) {
    next(error);
  }
}

export async function getMyBooksController(
  _req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const books = await getMyBooks(getAuthenticatedUserId(res));
    res.status(200).json({ books });
  } catch (error) {
    next(error);
  }
}

export async function updateBookController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  try {
    const id = req.params.id;

    if (typeof id !== "string") {
      res.status(400).json({ error: "INVALID_BOOK_ID" });
      return;
}

    if (!bookIdSchema.safeParse(id).success) {
      res.status(400).json({ error: "INVALID_BOOK_ID" });
      return;
    }

    const parsed = updateBookSchema.safeParse(req.body);

    if (!parsed.success) {
      res.status(400).json({
        error: "VALIDATION_ERROR",
        details: parsed.error.flatten(),
      });
      return;
    }

    const result = await updateBook(
      id,
      getAuthenticatedUserId(res),
      parsed.data
    );

    if ("error" in result) {
      const status =
        result.error === "BOOK_NOT_FOUND" ? 404 :
        result.error === "FORBIDDEN" ? 403 : 409;

      res.status(status).json({ error: result.error });
      return;
    }

    res.status(200).json({ book: result.book });
  } catch (error) {
    next(error);
  }
}

export async function deleteBookController(
  req: Request,
  res: Response,
  next: NextFunction
) {
  
try {
  const id = req.params.id;

  if (typeof id !== "string") {
    res.status(400).json({ error: "INVALID_BOOK_ID" });
    return;
  }

  if (!bookIdSchema.safeParse(id).success) {
    res.status(400).json({ error: "INVALID_BOOK_ID" });
    return;
  }

  const result = await deleteBook(
    id,
    getAuthenticatedUserId(res)
  );

  if ("error" in result) {
    const status =
      result.error === "BOOK_NOT_FOUND" ? 404 :
      result.error === "FORBIDDEN" ? 403 : 409;

    res.status(status).json({ error: result.error });
    return;
  }

  res.status(204).send();
} catch (error) {
  next(error);
  }

}