import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../src/app.js";
import { Review } from "../../src/models/index.js";
import { auth } from "../helpers/authHelpers.js";
import {
	createUser,
	createTableType,
	createTable,
	createReservation,
} from "../helpers/testHelpers.js";

describe("GET admin/stats/table-type-stat", () => {
	it("200: returns statistics grouped by table type", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();

		const tableType = await createTableType();
		const table = await createTable(tableType);

		const reservation1 = await createReservation(user, table, {
			guests: 2,
			status: "completed",
			reservationDatetime: new Date("2026-01-05T12:00:00.000Z"),
		});

		const reservation2 = await createReservation(user, table, {
			guests: 4,
			status: "completed",
			reservationDatetime: new Date("2026-01-15T12:00:00.000Z"),
		});

		await createReservation(user, table, {
			guests: 3,
			status: "completed",
			reservationDatetime: new Date("2026-01-25T12:00:00.000Z"),
		});

		await Review.create({
			userId: user.id,
			reservationId: reservation1.id,
			rating: 4,
			comment: "Nice",
		});

		await Review.create({
			userId: user.id,
			reservationId: reservation2.id,
			rating: 5,
			comment: "Great",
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
			status: "completed",
			reservationDatetime: new Date("2026-01-15T12:00:00.000Z"),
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
			reservationDatetime: new Date("2026-01-15T12:00:00.000Z"),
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

		await createReservation(user, table, {
			status: "completed",
			reservationDatetime: new Date("2026-01-15T12:00:00.000Z"),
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
});
