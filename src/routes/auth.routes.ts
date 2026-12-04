import { Router } from "express";
import { login, logout, me, refresh, register } from "../controllers/auth.controller.js";
import { authMiddleware } from "../middlewares/auth.middleware.js";
import {
  loginLimiter,
  refreshLimiter,
  signupLimiter,
} from "../middlewares/rateLimit.middleware.js";

const router = Router();

// Handlers chaînés : le limiteur s'exécute d'abord, puis appelle next().
router.post("/register", signupLimiter, register);
router.post("/login", loginLimiter, login);
router.post("/refresh", refreshLimiter, refresh);
router.post("/logout", logout);
router.get("/me", authMiddleware, me);

export default router;
