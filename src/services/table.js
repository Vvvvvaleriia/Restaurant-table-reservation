import TableRepository from "../repositories/table.js";
import ReservationRepository from "../repositories/reservation.js";
import { AppError } from "../errors/AppError.js";
import { sequelize } from "../db.js";
import { paginatedResponse, parsePagination } from "../utils/pagination.js";
import {
	checkAllowedFields,
	checkNumber,
	checkUuid,
} from "../utils/validation.js";
import {
	tableExists,
	tableNumberExists,
	tableTypeExists,
} from "../utils/exists.js";

export default class TableService {
	static async create(data) {
		const allowedFields = ["tableNumber", "seats", "tableTypeId"];
		checkAllowedFields(allowedFields, data);

		const { tableNumber, seats, tableTypeId } = data;

		if (
			tableNumber === undefined ||
			seats === undefined ||
			tableTypeId === undefined
		) {
			throw AppError.badRequest(
				"Table number, seats and table type id are required",
			);
		}

		checkNumber(tableNumber, "Table number must be positive integer", {
			min: 1,
			max: 9999,
		});
		checkNumber(seats, "Seats must be positive integer", {
			min: 1,
			max: 50,
		});

		checkUuid(tableTypeId, "table type");

		await tableTypeExists(tableTypeId);

		await tableNumberExists(tableNumber);

		const table = await TableRepository.create({
			tableNumber,
			seats,
			tableTypeId,
		});

		return {
			id: table.id,
			tableNumber: table.tableNumber,
			seats: table.seats,
			tableTypeId: table.tableTypeId,
		};
	}

	static async getAll(limit, page) {
		const parsedLimit = Number(limit);
		const parsedPage = Number(page);

		const { offset } = parsePagination(parsedLimit, parsedPage);

		const { count, rows } = await TableRepository.findAll({
			limit: parsedLimit,
			offset,
		});

		return paginatedResponse(count, rows, parsedLimit, parsedPage);
	}

	static async getById(id) {
		return await tableExists(id);
	}

	static async update(id, data) {
		const allowedFields = [
			"tableNumber",
			"seats",
			"tableTypeId",
			"version",
		];
		checkAllowedFields(allowedFields, data);

		const { tableNumber, seats, tableTypeId, version } = data;

		if (version === undefined) {
			throw AppError.badRequest("Version is required");
		}
		checkNumber(version, "Version must be a non-negative integer", {
			min: 0,
		});

		const changes = {};

		if (tableNumber !== undefined) {
			checkNumber(tableNumber, "Table number must be positive integer", {
				min: 1,
				max: 9999,
			});
			changes.tableNumber = tableNumber;
		}

		if (seats !== undefined) {
			checkNumber(seats, "Seats must be positive integer", {
				min: 1,
				max: 50,
			});
			changes.seats = seats;
		}

		if (tableTypeId !== undefined) {
			checkUuid(tableTypeId, "table type");
			changes.tableTypeId = tableTypeId;
		}

		if (Object.keys(changes).length === 0) {
			throw AppError.badRequest("Nothing to update");
		}

		const transaction = await sequelize.transaction();

		try {
			const table = await tableExists(id, transaction);

			if (table.version !== version) {
				throw AppError.conflict(
					"Table was modified by someone else, reload and retry",
				);
			}

			if (
				changes.tableNumber !== undefined &&
				changes.tableNumber !== table.tableNumber
			) {
				await tableNumberExists(changes.tableNumber, transaction);
			}

			if (changes.tableTypeId !== undefined) {
				await tableTypeExists(changes.tableTypeId, transaction);
			}

			if (changes.seats !== undefined && changes.seats < table.seats) {
				const conflicts =
					await ReservationRepository.findFutureActiveOverCapacity(
						id,
						changes.seats,
						transaction,
					);

				if (conflicts.length > 0) {
					throw AppError.conflict(
						`${conflicts.length} active reservation(s) exceed the new capacity`,
					);
				}
			}

			await TableRepository.update(table, changes, transaction);

			await transaction.commit();
		} catch (error) {
			await transaction.rollback();
			throw error;
		}

		return await TableRepository.findById(id);
	}

	static async delete(id) {
		const transaction = await sequelize.transaction();

		try {
			const table = await tableExists(id, transaction);

			await ReservationRepository.cancelActiveByTableId(id, transaction);
			await TableRepository.softDelete(table, transaction);

			await transaction.commit();
			return table;
		} catch (error) {
			await transaction.rollback();
			throw error;
		}
	}
}
