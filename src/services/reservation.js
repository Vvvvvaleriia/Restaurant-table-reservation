import ReservationRepository from "../repositories/reservation.js";
import ReviewRepository from "../repositories/review.js";
import { AppError } from "../errors/AppError.js";
import { sequelize } from "../db.js";
import { paginatedResponse, parsePagination } from "../utils/pagination.js";
import {
	checkAllowedFields,
	checkNumber,
	checkUuid,
	parseFutureDate,
	checkEnum,
	checkName,
	checkEmail,
	checkPassword,
	checkPhone,
} from "../utils/validation.js";
import {
	reservationExists,
	checkTableAvailable,
	tableExists,
	userExists,
	checkEmailNotTaken,
} from "../utils/exists.js";
import checkOwnerOrAdmin from "../utils/access.js";
import bcrypt from "bcrypt";
import { Table } from "../models/table.js";
import TableRepository from "../repositories/table.js";
import UserRepository from "../repositories/user.js";
import AuthRepository from "../repositories/auth.js";

const STATUSES = ["active", "cancelled", "completed"];

export default class ReservationService {
	static async create(userId, data) {
		const allowedFields = ["reservationDatetime", "guests", "tableId"];
		checkAllowedFields(allowedFields, data);

		const { reservationDatetime, guests, tableId } = data;

		if (
			reservationDatetime === undefined ||
			guests === undefined ||
			tableId === undefined
		) {
			throw AppError.badRequest(
				"Reservation datetime, guests and table ID are required",
			);
		}

		const reservationDate = parseFutureDate(reservationDatetime);
		checkNumber(guests, "Guests must be a positive integer");
		checkUuid(tableId, "table");

		const transaction = await sequelize.transaction();

		try {
			await userExists(userId, transaction);

			const table = await TableRepository.findByIdForUpdate(
				tableId,
				transaction,
			);

			if (!table) throw AppError.notFound("Table not found");

			if (guests > table.seats) {
				throw AppError.badRequest(
					"Number of guests exceeds table capacity",
				);
			}

			await checkTableAvailable(
				tableId,
				reservationDate,
				undefined,
				transaction,
			);

			const reservation = await ReservationRepository.create(
				{
					reservationDatetime: reservationDate,
					guests,
					userId,
					tableId,
				},
				transaction,
			);

			await transaction.commit();
			return await ReservationRepository.findById(reservation.id);
		} catch (error) {
			await transaction.rollback();
			throw error;
		}
	}

	static async registerAndCreate(data) {
		const allowedFields = ["userData", "reservationData"];
		checkAllowedFields(allowedFields, data);

		const { userData, reservationData } = data;

		if (
			!userData ||
			!reservationData ||
			typeof userData !== "object" ||
			typeof reservationData !== "object"
		) {
			throw AppError.badRequest(
				"User data and reservation data are required",
			);
		}

		const userFields = ["name", "email", "phone", "password"];
		checkAllowedFields(userFields, userData);

		const reservationFields = ["reservationDatetime", "guests", "tableId"];
		checkAllowedFields(reservationFields, reservationData);

		const name = checkName(userData.name);
		const email = checkEmail(userData.email);
		const phone = checkPhone(userData.phone);
		checkPassword(userData.password);

		const { reservationDatetime, guests, tableId } = reservationData;

		const reservationDate = parseFutureDate(reservationDatetime);
		checkNumber(guests, "Guests must be a positive integer");
		checkUuid(tableId, "table");

		await checkEmailNotTaken(email);
		const passwordHash = await bcrypt.hash(userData.password, 10);

		const transaction = await sequelize.transaction();

		try {
			const table = await TableRepository.findByIdForUpdate(
				tableId,
				transaction,
			);

			if (!table) {
				throw AppError.notFound("Table not found");
			}

			if (guests > table.seats) {
				throw AppError.badRequest(
					"Number of guests exceeds table capacity",
				);
			}

			await checkTableAvailable(
				tableId,
				reservationDate,
				undefined,
				transaction,
			);

			const user = await AuthRepository.create(
				{ name, email, phone, passwordHash },
				transaction,
			);
			const reservation = await ReservationRepository.create(
				{
					reservationDatetime: reservationDate,
					guests,
					userId: user.id,
					tableId,
				},
				transaction,
			);

			await transaction.commit();
			return await ReservationRepository.findById(reservation.id);
		} catch (error) {
			await transaction.rollback();
			throw error;
		}
	}

	static async getAll(limit, page) {
		const parsedLimit = Number(limit);
		const parsedPage = Number(page);

		const { offset } = parsePagination(parsedLimit, parsedPage);

		const { count, rows } = await ReservationRepository.findAll({
			limit: parsedLimit,
			offset,
		});

		return paginatedResponse(count, rows, parsedLimit, parsedPage);
	}

	static async getById(userId, role, id) {
		const reservation = await reservationExists(id);

		checkOwnerOrAdmin(reservation.userId, userId, role);

		return reservation;
	}

	static async update(id, data) {
		const allowedFields = [
			"reservationDatetime",
			"guests",
			"tableId",
			"status",
		];
		checkAllowedFields(allowedFields, data);

		const { reservationDatetime, guests, tableId, status } = data;

		const changes = {};

		if (status !== undefined) {
			checkEnum(
				status,
				STATUSES,
				"Status must be active, cancelled or completed",
			);
			changes.status = status;
		}

		if (reservationDatetime !== undefined) {
			changes.reservationDatetime = parseFutureDate(reservationDatetime);
		}

		if (guests !== undefined) {
			checkNumber(guests, "Guests must be a positive integer");
			changes.guests = guests;
		}

		if (tableId !== undefined) {
			checkUuid(tableId, "table");
			changes.tableId = tableId;
		}

		const changesDetails =
			reservationDatetime !== undefined ||
			guests !== undefined ||
			tableId !== undefined;

		const transaction = await sequelize.transaction();

		try {
			const reservation = await ReservationRepository.findByIdForUpdate(
				id,
				transaction,
			);

			if (!reservation) {
				throw AppError.notFound("Reservation not found");
			}

			const targetTable = await TableRepository.findByIdForUpdate(
				targetTableId,
				transaction,
			);

			if (!targetTable) throw AppError.notFound("Table not found");

			const TRANSITIONS = {
				active: ["cancelled", "completed"],
				cancelled: [],
				completed: [],
			};

			if (
				changes.status !== undefined &&
				changes.status !== reservation.status
			) {
				if (!TRANSITIONS[reservation.status].includes(changes.status)) {
					throw AppError.conflict(
						`Can't change status from ${reservation.status} to ${changes.status}`,
					);
				}
				if (changes.status === "completed" && targetDate > new Date()) {
					throw AppError.conflict(
						"Future reservation can't be completed",
					);
				}
			}

			if (changesDetails && reservation.status !== "active") {
				throw AppError.conflict(
					"Only active reservation can be changed",
				);
			}

			if (
				changesDetails &&
				reservation.reservationDatetime <= new Date()
			) {
				throw AppError.conflict("Reservation can't be updated");
			}

			const targetTableId = changes.tableId ?? reservation.tableId;
			const targetGuests = changes.guests ?? reservation.guests;
			const targetStatus = changes.status ?? reservation.status;
			const targetDate =
				changes.reservationDatetime ?? reservation.reservationDatetime;

			if (targetGuests > targetTable.seats) {
				throw AppError.badRequest(
					"Number of guests exceeds table capacity",
				);
			}

			if (
				targetStatus === "active" &&
				(changesDetails || reservation.status !== "active")
			) {
				await checkTableAvailable(
					targetTableId,
					targetDate,
					id,
					transaction,
				);
			}

			await ReservationRepository.update(
				reservation,
				changes,
				transaction,
			);
			await transaction.commit();

			return await ReservationRepository.findById(id);
		} catch (error) {
			await transaction.rollback();
			throw error;
		}
	}

	static async cancel(userId, role, id) {
		const transaction = await sequelize.transaction();

		try {
			const reservation = await ReservationRepository.findByIdForUpdate(
				id,
				transaction,
			);

			if (!reservation) throw AppError.notFound("Reservation not found");

			checkOwnerOrAdmin(reservation.userId, userId, role);

			if (["cancelled", "completed"].includes(reservation.status)) {
				throw AppError.conflict("Reservation can't be cancelled");
			}

			if (
				role !== "admin" &&
				reservation.reservationDatetime <= new Date()
			) {
				throw AppError.conflict(
					"Reservation has already started or passed",
				);
			}

			await ReservationRepository.update(
				reservation,
				{
					status: "cancelled",
				},
				transaction,
			);

			await transaction.commit();
			return await ReservationRepository.findById(id);
		} catch (error) {
			await transaction.rollback();
			throw error;
		}
	}

	static async delete(userId, role, id) {
		const transaction = await sequelize.transaction();

		try {
			const reservation = await reservationExists(id, transaction);

			checkOwnerOrAdmin(reservation.userId, userId, role);

			await ReviewRepository.deleteByReservationId(id, transaction);
			await ReservationRepository.softDelete(id, transaction);

			await transaction.commit();
			return reservation;
		} catch (error) {
			await transaction.rollback();
			throw error;
		}
	}
}
