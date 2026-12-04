import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../../src/app.js";
import {
	User,
	TableType,
	Table,
	Reservation,
	Review,
} from "../../../src/models/index.js";
import { createAccessToken } from "../../../src/utils/token.js";

let counter = 0;

async function createUser(overrides = {}) {
	counter += 1;
	return await User.create({
		name: "Test User",
		email: `user${counter}@example.com`,
		phone: "+380501234567",
		passwordHash: "x".repeat(60),
		...overrides,
	});
}

async function createTableType(overrides = {}) {
	counter += 1;

	return await TableType.create({
		name: `Type ${counter}`,
		description: "Some description",
		markup: 10,
		...overrides,
	});
}

async function createTable(tableType, overrides = {}) {
	counter += 1;

	return await Table.create({
		tableNumber: counter,
		seats: 4,
		tableTypeId: tableType.id,
		...overrides,
	});
}

async function createReservation(user, table, overrides = {}) {
	return await Reservation.create({
		userId: user.id,
		tableId: table.id,
		guests: 2,
		reservationDatetime: new Date("2026-01-15T12:00:00.000Z"),
		status: "completed",
		...overrides,
	});
}

async function createReview(user, reservation, overrides = {}) {
	return await Review.create({
		userId: user.id,
		reservationId: reservation.id,
		rating: 4,
		comment: "Nice",
		...overrides,
	});
}

function auth(user) {
	return {
		Authorization: `Bearer ${createAccessToken(user)}`,
	};
}

describe("GET admin/stats/table-type-stat", () => {
	it("200: returns statistics grouped by table type", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();

		const tableType = await createTableType();
		const table = await createTable(tableType);

		const reservation1 = await createReservation(user, table, {
			guests: 2,
			reservationDatetime: new Date("2026-01-05T12:00:00.000Z"),
		});

		const reservation2 = await createReservation(user, table, {
			guests: 4,
			reservationDatetime: new Date("2026-01-15T12:00:00.000Z"),
		});

		await createReservation(user, table, {
			guests: 3,
			reservationDatetime: new Date("2026-01-25T12:00:00.000Z"),
		});

		await createReview(user, reservation1, { rating: 4 });
		await createReview(user, reservation2, { rating: 5 });

		const resp = await request(app)
			.get("/admin/stats/table-type-stat")
			.query({
				from: "2026-01-01",
				to: "2026-01-31",
			})
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body).toHaveLength(1);

		expect(resp.body[0]).toMatchObject({
			tableTypeId: tableType.id,
			tableTypeName: tableType.name,
			reservationsCount: 3,
			totalGuest: 9,
			avgGuests: 3,
			reviewsCount: 2,
			avgRating: 4.5,
		});

		expect(resp.body[0].firstReservation).toBe("2026-01-05T12:00:00.000Z");
		expect(resp.body[0].lastReservation).toBe("2026-01-25T12:00:00.000Z");
	});

	it("200: includes reservations without reviews", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();

		const tableType = await createTableType();
		const table = await createTable(tableType);

		await createReservation(user, table, {
			guests: 2,
		});

		const resp = await request(app)
			.get("/admin/stats/table-type-stat")
			.query({
				from: "2026-01-01",
				to: "2026-01-31",
			})
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body).toHaveLength(1);

		expect(resp.body[0]).toMatchObject({
			reservationsCount: 1,
			totalGuest: 2,
			avgGuests: 2,
			reviewsCount: 0,
			avgRating: null,
		});
	});

	it("200: includes only completed reservations", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();

		const tableType = await createTableType();
		const table = await createTable(tableType);

		await createReservation(user, table, {
			guests: 2,
			status: "completed",
		});

		await createReservation(user, table, {
			guests: 5,
			status: "active",
		});

		await createReservation(user, table, {
			guests: 4,
			status: "cancelled",
		});

		const resp = await request(app)
			.get("/admin/stats/table-type-stat")
			.query({
				from: "2026-01-01",
				to: "2026-01-31",
			})
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body).toHaveLength(1);

		expect(resp.body[0]).toMatchObject({
			reservationsCount: 1,
			totalGuest: 2,
			avgGuests: 2,
		});
	});

	it("200: uses minReservations = 1 by default", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();

		const tableType = await createTableType();
		const table = await createTable(tableType);

		await createReservation(user, table);

		const resp = await request(app)
			.get("/admin/stats/table-type-stat")
			.query({
				from: "2026-01-01",
				to: "2026-01-31",
			})
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body).toHaveLength(1);
		expect(resp.body[0].reservationsCount).toBe(1);
	});

	it("200: returns an empty array when there are no completed reservations", async () => {
		const admin = await createUser({ role: "admin" });

		await createTableType();

		const resp = await request(app)
			.get("/admin/stats/table-type-stat")
			.query({
				from: "2026-01-01",
				to: "2026-01-31",
			})
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body).toEqual([]);
	});

	it.each([
		{
			query: { to: "2026-01-31" },
			message: "from is required",
		},
		{
			query: { from: "2026-01-01" },
			message: "to is required",
		},
		{
			query: {
				from: "invalid",
				to: "2026-01-31",
			},
			message: "Invalid from date",
		},
		{
			query: {
				from: "2026-01-01",
				to: "invalid",
			},
			message: "Invalid to date",
		},
		{
			query: {
				from: "2026-02-01",
				to: "2026-01-01",
			},
			message: "'from' must not be later than 'to'",
		},
		{
			query: {
				from: "2026-01-01",
				to: "2026-01-31",
				minReservations: "0",
			},
			message: "minReservations must be a positive integer",
		},
		{
			query: {
				from: "2026-01-01",
				to: "2026-01-31",
				minReservations: "-1",
			},
			message: "minReservations must be a positive integer",
		},
		{
			query: {
				from: "2026-01-01",
				to: "2026-01-31",
				minReservations: "1.5",
			},
			message: "minReservations must be a positive integer",
		},
		{
			query: {
				from: "2026-01-01",
				to: "2026-01-31",
				minReservations: "abc",
			},
			message: "minReservations must be a positive integer",
		},
	])("400: invalid query parameters", async ({ query, message }) => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.get("/admin/stats/table-type-stat")
			.query(query)
			.set(auth(admin));

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(message);
	});

	it("401: no token", async () => {
		const resp = await request(app)
			.get("/admin/stats/table-type-stat")
			.query({
				from: "2026-01-01",
				to: "2026-01-31",
			});

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Access token is required");
	});

	it("403: regular user is not allowed", async () => {
		const user = await createUser();

		const resp = await request(app)
			.get("/admin/stats/table-type-stat")
			.query({
				from: "2026-01-01",
				to: "2026-01-31",
			})
			.set(auth(user));

		expect(resp.status).toBe(403);
		expect(resp.body.message).toBe("Access denied. Admin only");
	});
});

describe("GET /admin/stats/tables-without-reservations", () => {
	it("200: returns tables without reservations and their table type", async () => {
		const admin = await createUser({ role: "admin" });

		const type1 = await createTableType({
			name: "Near Window",
			description: "Tables near the window",
			markup: 10,
		});

		const type2 = await createTableType({
			name: "VIP",
			description: "VIP tables",
			markup: 20,
		});

		const table1 = await createTable(type1);
		const table2 = await createTable(type2);

		const resp = await request(app)
			.get("/admin/stats/tables-without-reservations")
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body.count).toBe(2);
		expect(resp.body.tables).toHaveLength(2);

		const returnedTable1 = resp.body.tables.find(
			(table) => table.id === table1.id,
		);

		const returnedTable2 = resp.body.tables.find(
			(table) => table.id === table2.id,
		);

		expect(returnedTable1).toBeDefined();
		expect(returnedTable2).toBeDefined();

		expect(returnedTable1.tableType).toMatchObject({
			name: "Near Window",
			description: "Tables near the window",
		});

		expect(returnedTable2.tableType).toMatchObject({
			name: "VIP",
			description: "VIP tables",
		});
	});

	it("200: excludes tables that have reservations", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();

		const tableType = await createTableType();

		const reservedTable = await createTable(tableType);
		const freeTable = await createTable(tableType);

		await createReservation(user, reservedTable);

		const resp = await request(app)
			.get("/admin/stats/tables-without-reservations")
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body.count).toBe(1);
		expect(resp.body.tables).toHaveLength(1);

		expect(resp.body.tables[0].id).toBe(freeTable.id);
	});

	it("200: includes a table if its only reservation was soft-deleted", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();

		const tableType = await createTableType();
		const table = await createTable(tableType);

		const reservation = await createReservation(user, table);

		await reservation.destroy();

		const resp = await request(app)
			.get("/admin/stats/tables-without-reservations")
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body.count).toBe(1);
		expect(resp.body.tables[0].id).toBe(table.id);
	});

	it("200: excludes soft-deleted tables", async () => {
		const admin = await createUser({ role: "admin" });

		const tableType = await createTableType();

		const activeTable = await createTable(tableType);
		const deletedTable = await createTable(tableType);

		await deletedTable.destroy();

		const resp = await request(app)
			.get("/admin/stats/tables-without-reservations")
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body.count).toBe(1);
		expect(resp.body.tables[0].id).toBe(activeTable.id);
	});

	it("200: returns an empty result when all tables have reservations", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();

		const tableType = await createTableType();
		const table = await createTable(tableType);

		await createReservation(user, table);

		const resp = await request(app)
			.get("/admin/stats/tables-without-reservations")
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body).toEqual({
			count: 0,
			tables: [],
		});
	});

	it("200: returns an empty result when there are no tables", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.get("/admin/stats/tables-without-reservations")
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body).toEqual({
			count: 0,
			tables: [],
		});
	});

	it("401: no token", async () => {
		const resp = await request(app).get(
			"/admin/stats/tables-without-reservations",
		);

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Access token is required");
	});

	it("403: regular user is not allowed", async () => {
		const user = await createUser();

		const resp = await request(app)
			.get("/admin/stats/tables-without-reservations")
			.set(auth(user));

		expect(resp.status).toBe(403);
		expect(resp.body.message).toBe("Access denied. Admin only");
	});
});
