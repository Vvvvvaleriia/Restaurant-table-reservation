import { col, fn, Op, where, literal } from "sequelize";
import { TableType } from "../models/tableType.js";
import { Review } from "../models/review.js";
import { Reservation } from "../models/reservation.js";
import { Table } from "../models/table.js";

export default class StatsRepository {
	// Статистика по типам столиків за вибраний переіод часу, лише з завершених бронювань
	static async getTableTypeStats({ from, to, minReservations }) {
		const reservationId = col("tables->reservations.id");
		const reservationGuests = col("tables->reservations.guests");
		const reservationDatetime = col(
			"tables->reservations.reservation_datetime",
		);
		const reviewId = col("tables->reservations->review.id");
		const reviewRating = col("tables->reservations->review.rating");

		return await TableType.findAll({
			attributes: [
				"id",
				"name",
				[fn("COUNT", reservationId), "reservationsCount"],
				[fn("SUM", reservationGuests), "totalGuests"],
				[fn("AVG", reservationGuests), "avgGuests"],
				[fn("MIN", reservationDatetime), "firstReservation"],
				[fn("MAX", reservationDatetime), "lastReservation"],
				[fn("COUNT", reviewId), "reviewsCount"],
				[fn("AVG", reviewRating), "avgRating"],
				[
					literal(
						`RANK() OVER (ORDER BY COUNT("tables->reservations"."id") DESC)`,
					),
					"rank",
				],
			],
			include: [
				{
					model: Table,
					as: "tables",
					attributes: [],
					required: true,
					include: [
						{
							model: Reservation,
							as: "reservations",
							attributes: [],
							required: true,
							where: {
								status: "completed",
								reservationDatetime: {
									[Op.between]: [from, to],
								},
							},
							include: [
								{
									model: Review,
									as: "review",
									attributes: [],
									required: false,
								},
							],
						},
					],
				},
			],
			group: ["TableType.id", "TableType.name"],
			having: literal(
				`COUNT("tables->reservations"."id") >= ${Number(minReservations || 0)}`,
			),
			order: [[literal('"reservationsCount"'), "DESC"]],
			raw: true,
		});
	}

	//столики, які жодного разу не бронювалися
	static async tablesWithoutReservations() {
		return await Table.findAll({
			where: {
				deletedAt: null,
				id: {
					[Op.notIn]: literal(`(
						SELECT DISTINCT table_id
						FROM reservations
						WHERE deleted_at IS NULL AND table_id IS NOT NULL
						)`),
				},
			},
			include: [
				{
					model: TableType,
					as: "tableType",
					attributes: ["name", "description", "markup"],
				},
			],
			order: [["tableNumber", "ASC"]],
		});
	}
}
