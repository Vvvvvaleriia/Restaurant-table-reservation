import { Router } from "express";
import TableTypeController from "../controllers/tableType.js";
import authMiddleware from "../middleware/checkToken.js";
import validateBodyMiddleware from "../middleware/validateBody.js";
import checkUuidMiddleware from "../middleware/checkUUID.js";
import adminMiddleware from "../middleware/adminMiddleware.js";
import errorMiddleware from "../middleware/errorMiddleware.js";

export const router = Router();

router.post(
	"/",
	authMiddleware,
	adminMiddleware,
	validateBodyMiddleware,
	errorMiddleware,
	TableTypeController.create,
);
router.get("/", TableTypeController.getAll);
router.get(
	"/:id",
	checkUuidMiddleware,
	errorMiddleware,
	TableTypeController.getById,
);
router.put(
	"/:id",
	authMiddleware,
	adminMiddleware,
	validateBodyMiddleware,
	checkUuidMiddleware,
	errorMiddleware,
	TableTypeController.update,
);
router.delete(
	"/:id",
	authMiddleware,
	adminMiddleware,
	checkUuidMiddleware,
	errorMiddleware,
	TableTypeController.delete,
);
