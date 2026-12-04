import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../../src/app.js";
import { User } from "../../../src/models/user.js";
import { Table } from "../../../src/models/table.js";
import { TableType } from "../../../src/models/tableType.js";
import { Reservation } from "../../../src/models/reservation.js";
import { createAccessToken } from "../../../src/utils/token.js";

const NON_EXISTENT_ID = "00000000-0000-4000-8000-000000000000";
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

	it("400: empty body", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.post("/tables")
			.set(auth(admin))
			.send({});

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid or empty request body");
		expect(await Table.count()).toBe(0);
	});

	it("400: required field is missing", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.post("/tables")
			.set(auth(admin))
			.send({ tableNumber: 5, seats: 4 });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(
			"Table number, seats and table type id are required",
		);
	});

	it.each([
		[
			"tableNumber is 0",
			{ tableNumber: 0 },
			"Table number must be positive integer",
		],
		[
			"tableNumber is above 9999",
			{ tableNumber: 10000 },
			"Table number must be positive integer",
		],
		["seats is a string", { seats: "4" }, "Seats must be positive integer"],
		["seats is above 50", { seats: 51 }, "Seats must be positive integer"],
		[
			"tableTypeId is not a uuid",
			{ tableTypeId: "abc" },
			"Invalid table type ID",
		],
	])("400: %s", async (_label, override, message) => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();

		const resp = await request(app)
			.post("/tables")
			.set(auth(admin))
			.send({
				tableNumber: 5,
				seats: 4,
				tableTypeId: type.id,
				...override,
			});

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(message);
		expect(await Table.count()).toBe(0);
	});

	it("401: no token", async () => {
		const resp = await request(app).post("/tables").send({});

		expect(resp.status).toBe(401);
	});

	it("403: regular user is not allowed", async () => {
		const user = await createUser();
		const type = await createTableType();

		const resp = await request(app)
			.post("/tables")
			.set(auth(user))
			.send({ tableNumber: 5, seats: 4, tableTypeId: type.id });

		expect(resp.status).toBe(403);
		expect(await Table.count()).toBe(0);
	});

	it("404: table type does not exist", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.post("/tables")
			.set(auth(admin))
			.send({ tableNumber: 5, seats: 4, tableTypeId: NON_EXISTENT_ID });

		expect(resp.status).toBe(404);
		expect(resp.body.message).toBe("Table type not found");
	});

	it("409: table number already exists", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();
		await createTable(type, { tableNumber: 5 });

		const resp = await request(app)
			.post("/tables")
			.set(auth(admin))
			.send({ tableNumber: 5, seats: 4, tableTypeId: type.id });

		expect(resp.status).toBe(409);
		expect(resp.body.message).toBe("This table number already exists");
		expect(await Table.count()).toBe(1);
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

	it.each([["limit=0"], ["limit=101"], ["page=0"], ["page=abc"]])(
		"400: invalid pagination (%s)",
		async (query) => {
			const resp = await request(app).get(`/tables?${query}`);

			expect(resp.status).toBe(400);
		},
	);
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

	it("400: invalid uuid", async () => {
		const user = await createUser();

		const resp = await request(app)
			.get("/tables/not-a-uuid")
			.set(auth(user));

		expect(resp.status).toBe(400);
	});

	it("401: no token", async () => {
		const resp = await request(app).get(`/tables/${NON_EXISTENT_ID}`);

		expect(resp.status).toBe(401);
	});

	it("404: table does not exist or is soft-deleted", async () => {
		const user = await createUser();
		const type = await createTableType();
		const table = await createTable(type);
		await table.destroy();

		const missing = await request(app)
			.get(`/tables/${NON_EXISTENT_ID}`)
			.set(auth(user));
		const deleted = await request(app)
			.get(`/tables/${table.id}`)
			.set(auth(user));

		expect(missing.status).toBe(404);
		expect(missing.body.message).toBe("Table not found");
		expect(deleted.status).toBe(404);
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

	it("400: version is missing", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();
		const table = await createTable(type);

		const resp = await request(app)
			.put(`/tables/${table.id}`)
			.set(auth(admin))
			.send({ seats: 5 });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Version is required");
	});

	it("400: nothing to update", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();
		const table = await createTable(type);

		const resp = await request(app)
			.put(`/tables/${table.id}`)
			.set(auth(admin))
			.send({ version: 0 });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Nothing to update");
	});

	it.each([
		[
			"tableNumber is 0",
			{ tableNumber: 0 },
			"Table number must be positive integer",
		],
		[
			"tableNumber is above 9999",
			{ tableNumber: 10000 },
			"Table number must be positive integer",
		],
		["seats is above 50", { seats: 51 }, "Seats must be positive integer"],
		[
			"tableTypeId is not a uuid",
			{ tableTypeId: "abc" },
			"Invalid table type ID",
		],
	])("400: %s, data is not changed", async (_label, body, message) => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();
		const table = await createTable(type, { tableNumber: 3, seats: 4 });

		const resp = await request(app)
			.put(`/tables/${table.id}`)
			.set(auth(admin))
			.send({ version: 0, ...body });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(message);

		const saved = await Table.findByPk(table.id);
		expect(saved.tableNumber).toBe(3);
		expect(saved.seats).toBe(4);
		expect(saved.version).toBe(0);
	});

	it("401: no token", async () => {
		const resp = await request(app)
			.put(`/tables/${NON_EXISTENT_ID}`)
			.send({ version: 0, seats: 5 });

		expect(resp.status).toBe(401);
	});

	it("403: regular user is not allowed", async () => {
		const user = await createUser();
		const type = await createTableType();
		const table = await createTable(type, { seats: 4 });

		const resp = await request(app)
			.put(`/tables/${table.id}`)
			.set(auth(user))
			.send({ version: 0, seats: 10 });

		expect(resp.status).toBe(403);
		expect((await Table.findByPk(table.id)).seats).toBe(4);
	});

	it("404: table or new table type does not exist", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();
		const table = await createTable(type);

		const noTable = await request(app)
			.put(`/tables/${NON_EXISTENT_ID}`)
			.set(auth(admin))
			.send({ version: 0, seats: 5 });
		const noType = await request(app)
			.put(`/tables/${table.id}`)
			.set(auth(admin))
			.send({ version: 0, tableTypeId: NON_EXISTENT_ID });

		expect(noTable.status).toBe(404);
		expect(noTable.body.message).toBe("Table not found");
		expect(noType.status).toBe(404);
		expect(noType.body.message).toBe("Table type not found");
	});

	it("409: stale version", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();
		const table = await createTable(type, { seats: 4 });

		const first = await request(app)
			.put(`/tables/${table.id}`)
			.set(auth(admin))
			.send({ version: 0, seats: 6 });
		const second = await request(app)
			.put(`/tables/${table.id}`)
			.set(auth(admin))
			.send({ version: 0, seats: 8 });

		expect(first.status).toBe(200);
		expect(second.status).toBe(409);
		expect(second.body.message).toBe(
			"Table was modified by someone else, reload and retry",
		);
		expect((await Table.findByPk(table.id)).seats).toBe(6);
	});

	it("409: table number is taken by another table", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();
		const table = await createTable(type, { tableNumber: 3 });
		await createTable(type, { tableNumber: 4 });

		const resp = await request(app)
			.put(`/tables/${table.id}`)
			.set(auth(admin))
			.send({ version: 0, tableNumber: 4 });

		expect(resp.status).toBe(409);
		expect(resp.body.message).toBe("This table number already exists");
		expect((await Table.findByPk(table.id)).tableNumber).toBe(3);
	});

	it("409: reducing seats below guests of a future active reservation", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();
		const type = await createTableType();
		const table = await createTable(type, { seats: 6 });
		await createReservation(user, table, { guests: 4 });

		const resp = await request(app)
			.put(`/tables/${table.id}`)
			.set(auth(admin))
			.send({ version: 0, seats: 3 });

		expect(resp.status).toBe(409);
		expect(resp.body.message).toBe(
			"1 active reservation(s) exceed the new capacity",
		);

		const saved = await Table.findByPk(table.id);
		expect(saved.seats).toBe(6);
		expect(saved.version).toBe(0);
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

	it("401: no token", async () => {
		const resp = await request(app).delete(`/tables/${NON_EXISTENT_ID}`);

		expect(resp.status).toBe(401);
	});

	it("403: regular user is not allowed", async () => {
		const user = await createUser();
		const type = await createTableType();
		const table = await createTable(type);

		const resp = await request(app)
			.delete(`/tables/${table.id}`)
			.set(auth(user));

		expect(resp.status).toBe(403);
		expect(await Table.findByPk(table.id)).not.toBeNull();
	});

	it("404: table does not exist or was already deleted", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();
		const table = await createTable(type);

		const missing = await request(app)
			.delete(`/tables/${NON_EXISTENT_ID}`)
			.set(auth(admin));
		await request(app).delete(`/tables/${table.id}`).set(auth(admin));
		const again = await request(app)
			.delete(`/tables/${table.id}`)
			.set(auth(admin));

		expect(missing.status).toBe(404);
		expect(again.status).toBe(404);
	});
});
