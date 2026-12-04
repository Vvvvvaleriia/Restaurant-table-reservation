import { Router } from "express";
import UserController from "../controllers/user.js";
import authMiddleware from "../middleware/checkToken.js";
import validateBodyMiddleware from "../middleware/validateBody.js";
import checkUuidMiddleware from "../middleware/checkUUID.js";
import adminMiddleware from "../middleware/adminMiddleware.js";
import errorMiddleware from "../middleware/errorMiddleware.js";

export const router = Router();

router.get(
	"/",
	authMiddleware,
	adminMiddleware,
	errorMiddleware,
	UserController.getAll,
);
router.get(
	"/:id",
	authMiddleware,
	adminMiddleware,
	checkUuidMiddleware,
	errorMiddleware,
	UserController.getById,
);
router.put(
	"/:id",
	authMiddleware,
	validateBodyMiddleware,
	checkUuidMiddleware,
	errorMiddleware,
	UserController.update,
);
router.delete(
	"/:id",
	authMiddleware,
	checkUuidMiddleware,
	errorMiddleware,
	UserController.delete,
);
