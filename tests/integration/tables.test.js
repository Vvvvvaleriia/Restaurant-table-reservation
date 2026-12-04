import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../../src/app.js";
import {
	User,
	TableType,
	Table,
	Reservation,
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

async function createTableType() {
	counter += 1;
	return await TableType.create({ name: `Type ${counter}`, markup: 10 });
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
		reservationDatetime: new Date(Date.now() + 24 * 60 * 60 * 1000),
		status: "active",
		...overrides,
	});
}

function auth(user) {
	return { Authorization: `Bearer ${createAccessToken(user)}` };
}

describe("POST /tables", () => {
	it("201: admin creates a table", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();

		const resp = await request(app)
			.post("/tables")
			.set(auth(admin))
			.send({ tableNumber: 7, seats: 4, tableTypeId: type.id });

		expect(resp.status).toBe(201);
		expect(resp.body).toEqual({
			id: expect.any(String),
			tableNumber: 7,
			seats: 4,
			tableTypeId: type.id,
		});

		const saved = await Table.findByPk(resp.body.id);
		expect(saved.tableNumber).toBe(7);
		expect(saved.version).toBe(0);
	});

	it("201: number of a soft-deleted table can be used again", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();
		const old = await createTable(type, { tableNumber: 5 });
		await old.destroy();

		const resp = await request(app)
			.post("/tables")
			.set(auth(admin))
			.send({ tableNumber: 5, seats: 4, tableTypeId: type.id });

		expect(resp.status).toBe(201);
	});
});

describe("GET /tables", () => {
	it("200: public list table types", async () => {
		const type = await createTableType();
		await createTable(type);
		await createTable(type);
		await createTable(type);

		const resp = await request(app).get("/tables?limit=2&page=2");

		expect(resp.status).toBe(200);
		expect(resp.body.data).toHaveLength(1);
		expect(resp.body.data[0].tableType.name).toBe(type.name);
		expect(resp.body.pagination).toEqual({
			totalItems: 3,
			totalPages: 2,
			currentPage: 2,
			limit: 2,
		});
	});

	it("200: soft-deleted tables are not in the list", async () => {
		const type = await createTableType();
		await createTable(type);
		const deleted = await createTable(type);
		await deleted.destroy();

		const resp = await request(app).get("/tables");

		expect(resp.body.pagination.totalItems).toBe(1);
	});
});

describe("GET /tables/:id", () => {
	it("200: authorized user gets the table with its type", async () => {
		const user = await createUser();
		const type = await createTableType();
		const table = await createTable(type, { tableNumber: 12, seats: 6 });

		const resp = await request(app)
			.get(`/tables/${table.id}`)
			.set(auth(user));

		expect(resp.status).toBe(200);
		expect(resp.body).toMatchObject({
			id: table.id,
			tableNumber: 12,
			seats: 6,
		});
		expect(resp.body.tableType.name).toBe(type.name);
	});
});

describe("PUT /tables/:id", () => {
	it("200: admin updates the table, version is incremented", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();
		const newType = await createTableType();
		const table = await createTable(type, { tableNumber: 1, seats: 4 });

		const resp = await request(app)
			.put(`/tables/${table.id}`)
			.set(auth(admin))
			.send({
				version: 0,
				tableNumber: 20,
				seats: 6,
				tableTypeId: newType.id,
			});

		expect(resp.status).toBe(200);
		expect(resp.body.tableType.name).toBe(newType.name);

		const saved = await Table.findByPk(table.id);
		expect(saved.tableNumber).toBe(20);
		expect(saved.seats).toBe(6);
		expect(saved.tableTypeId).toBe(newType.id);
		expect(saved.version).toBe(1);
	});

	it("200: own table number is allowed", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();
		const table = await createTable(type, { tableNumber: 3 });

		const resp = await request(app)
			.put(`/tables/${table.id}`)
			.set(auth(admin))
			.send({ version: 0, tableNumber: 3, seats: 5 });

		expect(resp.status).toBe(200);
	});

	it("200: cancelled and past reservations do not block reducing seats", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();
		const type = await createTableType();
		const table = await createTable(type, { seats: 6 });
		await createReservation(user, table, {
			guests: 6,
			status: "cancelled",
		});
		await createReservation(user, table, {
			guests: 6,
			status: "completed",
			reservationDatetime: new Date(Date.now() - 24 * 60 * 60 * 1000),
		});

		const resp = await request(app)
			.put(`/tables/${table.id}`)
			.set(auth(admin))
			.send({ version: 0, seats: 2 });

		expect(resp.status).toBe(200);
	});
});

describe("DELETE /tables/:id", () => {
	it("200: admin soft-deletes the table", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();
		const table = await createTable(type);

		const resp = await request(app)
			.delete(`/tables/${table.id}`)
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(await Table.findByPk(table.id)).toBeNull();

		const deleted = await Table.findByPk(table.id, { paranoid: false });
		expect(deleted.deletedAt).not.toBeNull();
	});

	it("200: active reservations are cancelled, completed stay, other tables are not touched", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();
		const type = await createTableType();
		const table = await createTable(type);
		const other = await createTable(type);

		const future = await createReservation(user, table);
		const past = await createReservation(user, table, {
			reservationDatetime: new Date(Date.now() - 24 * 60 * 60 * 1000),
		});
		const completed = await createReservation(user, table, {
			status: "completed",
			reservationDatetime: new Date(Date.now() - 48 * 60 * 60 * 1000),
		});
		const otherReservation = await createReservation(user, other);

		const resp = await request(app)
			.delete(`/tables/${table.id}`)
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect((await Reservation.findByPk(future.id)).status).toBe(
			"cancelled",
		);
		expect((await Reservation.findByPk(past.id)).status).toBe("cancelled");
		expect((await Reservation.findByPk(completed.id)).status).toBe(
			"completed",
		);
		expect((await Reservation.findByPk(otherReservation.id)).status).toBe(
			"active",
		);
	});
});
