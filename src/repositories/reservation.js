import { Reservation, Table, TableType, User } from "../models/index.js";
import { LOCK, Op, Sequelize } from "sequelize";

const includeToReservation = [
	{
		model: User,
		as: "user",
		attributes: ["name", "email"],
	},
	{
		model: Table,
		as: "table",
		attributes: ["tableNumber", "seats"],
		include: [
			{
				model: TableType,
				as: "tableType",
				attributes: ["name", "description", "markup"],
			},
		],
	},
];

export default class ReservationRepository {
	static async create(data, transaction) {
		return await Reservation.create(data, { transaction });
	}

	static async findAll({ limit, offset }) {
		return await Reservation.findAndCountAll({
			where: {
				deletedAt: null,
			},
			limit: limit,
			offset: offset,
			order: [["createdAt", "DESC"]],
			include: includeToReservation,
		});
	}

	static async findById(id, transaction) {
		return await Reservation.findOne({
			where: {
				id,
				deletedAt: null,
			},
			include: includeToReservation,
			transaction,
		});
	}

	static async findFutureActiveOverCapacity(tableId, seats, transaction) {
		return await Reservation.findAll({
			where: {
				tableId,
				status: "active",
				guests: { [Op.gt]: seats },
				reservationDatetime: { [Op.gt]: new Date() },
			},
			transaction,
		});
	}

	static async findTimeConflict(
		tableId,
		dataTime,
		excludeId = undefined,
		transaction = undefined,
	) {
		const start = new Date(dataTime);
		const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);

		const where = {
			tableId,
			status: "active",
			deletedAt: null,
			[Op.and]: [
				Sequelize.where(
					Sequelize.col("reservation_datetime"),
					Op.lt,
					end,
				),
				Sequelize.where(
					Sequelize.literal(
						`"reservation_datetime" + INTERVAL '2 hours'`,
					),
					Op.gt,
					start,
				),
			],
		};

		if (excludeId) {
			where.id = { [Op.ne]: excludeId };
		}

		return await Reservation.findOne({
			where,
			transaction,
		});
	}

	static async update(reservation, data, transaction) {
		return await reservation.update(data, { transaction });
	}

	static async findByIdForUpdate(id, transaction) {
		return await Reservation.findByPk(id, {
			transaction,
			lock: LOCK.UPDATE,
		});
	}

	static async cancelActiveByUserId(userId, transaction) {
		return await Reservation.update(
			{ status: "cancelled" },
			{ where: { userId, status: "active" }, transaction },
		);
	}

	static async cancelActiveByTableId(tableId, transaction) {
		return await Reservation.update(
			{ status: "cancelled" },
			{
				where: {
					tableId,
					status: "active",
					reservationDatetime: { [Op.gt]: new Date() },
				},
				transaction,
			},
		);
	}

	static async softDelete(id, transaction) {
		const reservation = await Reservation.findByPk(id, { transaction });

		if (!reservation) {
			return null;
		}

		await reservation.destroy({ transaction });

		return reservation;
	}
}
