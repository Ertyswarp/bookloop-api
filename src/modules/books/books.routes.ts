import { Router } from "express";
import { authMiddleware } from "../../middlewares/auth.middleware";

import {
  createBookController,
  getAllBooksController,
  getBookByIdController,
  getMyBooksController,
  updateBookController,
  deleteBookController,
  getBookFiltersController,
} from "./books.controller";

const router = Router();

// Public routes
router.get("/", getAllBooksController);
router.get("/filters", getBookFiltersController);
// Protected routes
router.get("/mine", authMiddleware, getMyBooksController);
router.post("/", authMiddleware, createBookController);
router.put("/:id", authMiddleware, updateBookController);
router.patch("/:id", authMiddleware, updateBookController);
router.delete("/:id", authMiddleware, deleteBookController);

// Public book details
router.get("/:id", getBookByIdController);

export default router;