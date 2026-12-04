import { Router } from "express";
import {
  createBook,
  deleteBook,
  getBook,
  listBookFilters,
  listBooks,
  listMyBooks,
  updateBook,
} from "../controllers/book.controller.js";
import { authMiddleware } from "../middlewares/auth.middleware.js";

const router = Router();

router.get("/", listBooks);
router.get("/filters", listBookFilters);
router.get("/mine", authMiddleware, listMyBooks);
router.post("/", authMiddleware, createBook);
router.put("/:id", authMiddleware, updateBook);
router.patch("/:id", authMiddleware, updateBook);
router.delete("/:id", authMiddleware, deleteBook);
router.get("/:id", getBook);

export default router;
