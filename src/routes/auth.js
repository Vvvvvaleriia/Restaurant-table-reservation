import { Router } from "express";
import AuthController from "../controllers/auth.js";
import authMiddleware from "../middleware/checkToken.js";
import validateBodyMiddleware from "../middleware/validateBody.js";
import errorMiddleware from "../middleware/errorMiddleware.js";

export const router = Router();

router.post(
	"/register",
	validateBodyMiddleware,
	errorMiddleware,
	AuthController.register,
);
router.post(
	"/login",
	validateBodyMiddleware,
	errorMiddleware,
	AuthController.login,
);
router.get("/profile", authMiddleware, errorMiddleware, AuthController.profile);
router.post(
	"/refresh",
	validateBodyMiddleware,
	errorMiddleware,
	AuthController.refresh,
);
router.post(
	"/logout",
	validateBodyMiddleware,
	errorMiddleware,
	AuthController.logout,
);
