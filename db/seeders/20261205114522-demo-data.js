"use strict";
const bcrypt = require("bcrypt");

const uuid = (number) =>
	`00000000-0000-4000-8000-${String(number).padStart(12, "0")}`;

/** @type {import('sequelize-cli').Migration} */
module.exports = {
	async up(queryInterface, Sequelize) {
		const now = new Date();
		const hash = await bcrypt.hash("Password123", 10);

		const users = [
			{
				id: uuid(1),
				name: "Admin",
				email: "admin@example.com",
				phone: "+380500000001",
				password_hash: hash,
				role: "admin",
				deleted_at: null,
				created_at: now,
				updated_at: now,
			},
			...Array.from({ length: 7 }, (_, i) => ({
				id: uuid(i + 2),
				name: `Test User ${i + 1}`,
				email: `user${i + 1}@example.com`,
				phone: `+3805000000${String(i + 2).padStart(2, "0")}`,
				password_hash: hash,
				role: "user",
				deleted_at: null,
				created_at: now,
				updated_at: now,
			})),
		];

		await queryInterface.bulkInsert("users", users);

		const tableTypes = [
			{
				id: uuid(101),
				name: "Standard",
				description: "Standard tables",
				markup: 0,
				created_at: now,
				updated_at: now,
			},
			{
				id: uuid(102),
				name: "Window",
				description: "Tables near the window",
				markup: 10,
				created_at: now,
				updated_at: now,
			},
			{
				id: uuid(103),
				name: "VIP",
				description: "VIP tables",
				markup: 25,
				created_at: now,
				updated_at: now,
			},
			{
				id: uuid(104),
				name: "Family",
				description: "Tables for families",
				markup: 5,
				created_at: now,
				updated_at: now,
			},
		];

		await queryInterface.bulkInsert("table_types", tableTypes);

		const tableTypeIds = [uuid(101), uuid(102), uuid(103), uuid(104)];

		const tables = Array.from({ length: 12 }, (_, i) => ({
			id: uuid(201 + i),
			table_number: i + 1,
			seats: [2, 2, 4, 4, 4, 6, 6, 8, 2, 4, 6, 8][i],
			table_type_id: tableTypeIds[i % 4],
			version: 0,
			deleted_at: null,
			created_at: now,
			updated_at: now,
		}));

		await queryInterface.bulkInsert("tables", tables);

		const reservations = Array.from({ length: 40 }, (_, i) => {
			const reservationDate = new Date();

			reservationDate.setDate(reservationDate.getDate() - (2 + i * 2));
			reservationDate.setHours(18 + (i % 3), 0, 0, 0);

			const tableIndex = i % 12;
			const tableSeats = [2, 2, 4, 4, 4, 6, 6, 8, 2, 4, 6, 8];

			return {
				id: uuid(301 + i),
				user_id: uuid(2 + (i % 7)),
				table_id: uuid(201 + tableIndex),
				reservation_datetime: reservationDate,
				guests: Math.min(tableSeats[tableIndex], 2 + (i % 4)),
				status: i % 5 === 0 ? "cancelled" : "completed",
				created_at: now,
				updated_at: now,
			};
		});

		await queryInterface.bulkInsert("reservations", reservations);

		const reviews = reservations
			.filter((reservation, i) => {
				return i % 2 === 1 && reservation.status === "completed";
			})
			.map((reservation, i) => ({
				id: uuid(401 + i),
				user_id: reservation.user_id,
				reservation_id: reservation.id,
				rating: 3 + (i % 3),
				comment: [
					"Great service!",
					"Very nice restaurant.",
					"Everything was excellent!",
					"Good food and atmosphere.",
					"Would definitely visit again.",
				][i % 5],
				created_at: now,
				updated_at: now,
			}));

		await queryInterface.bulkInsert("reviews", reviews);
	},

	async down(queryInterface, Sequelize) {
		await queryInterface.bulkDelete(
			"reviews",
			{ id: Array.from({ length: 16 }, (_, i) => uuid(401 + i)) },
			{},
		);

		await queryInterface.bulkDelete(
			"reservations",
			{ id: Array.from({ length: 40 }, (_, i) => uuid(301 + i)) },
			{},
		);

		await queryInterface.bulkDelete(
			"tables",
			{ id: Array.from({ length: 12 }, (_, i) => uuid(201 + i)) },
			{},
		);

		await queryInterface.bulkDelete(
			"table_types",
			{ id: Array.from({ length: 4 }, (_, i) => uuid(101 + i)) },
			{},
		);

		await queryInterface.bulkDelete(
			"users",
			{ id: Array.from({ length: 8 }, (_, i) => uuid(i + 1)) },
			{},
		);
	},
};
