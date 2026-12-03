import { Router } from "express";
import authMiddleware from "../middleware/checkToken.js";
import adminMiddleware from "../middleware/adminMiddleware.js";
import StatsController from "../controllers/statistic.js";

export const router = Router();

router.get(
	"/table-type-stat",
	authMiddleware,
	adminMiddleware,
	StatsController.getTableTypeStats,
);
router.get(
	"/tables-without-reservations",
	authMiddleware,
	adminMiddleware,
	StatsController.tablesWithoutReservations,
);
