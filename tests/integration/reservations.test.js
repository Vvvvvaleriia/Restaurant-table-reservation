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

async function createTable(seats = 4) {
	counter += 1;

	const tableType = await TableType.create({
		name: `Type ${counter}`,
		markup: 10,
	});

	return await Table.create({
		tableNumber: counter,
		seats,
		tableTypeId: tableType.id,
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

function bookingBody(table, overrides = {}) {
	return {
		tableId: table.id,
		guests: 2,
		reservationDatetime: new Date(
			Date.now() + 48 * 60 * 60 * 1000,
		).toISOString(),
		...overrides,
	};
}

function guestBody(table, overrides = {}) {
	return {
		userData: {
			name: "New Guest",
			email: "new.guest@example.com",
			phone: "+380671112233",
			password: "password123",
		},
		reservationData: bookingBody(table),
		...overrides,
	};
}

function auth(user) {
	return { Authorization: `Bearer ${createAccessToken(user)}` };
}

describe("POST /reservations", () => {
	it("201: creates an active reservation for the current user", async () => {
		const user = await createUser();
		const table = await createTable();
		const body = bookingBody(table);

		const resp = await request(app)
			.post("/reservations")
			.set(auth(user))
			.send(body);

		expect(resp.status).toBe(201);
		expect(resp.body).toMatchObject({
			userId: user.id,
			tableId: table.id,
			guests: 2,
			status: "active",
		});

		const saved = await Reservation.findByPk(resp.body.id);
		expect(saved.reservationDatetime.toISOString()).toBe(
			body.reservationDatetime,
		);
	});

	it("201: slot exactly 2 hours after another reservation is free", async () => {
		const user = await createUser();
		const table = await createTable();
		const existing = await createReservation(user, table);
		const start = existing.reservationDatetime.getTime();

		const resp = await request(app)
			.post("/reservations")
			.set(auth(user))
			.send(
				bookingBody(table, {
					reservationDatetime: new Date(
						start + 2 * 60 * 60 * 1000,
					).toISOString(),
				}),
			);

		expect(resp.status).toBe(201);
	});

	it("201: slot of a cancelled reservation is free", async () => {
		const user = await createUser();
		const table = await createTable();
		const cancelled = await createReservation(user, table, {
			status: "cancelled",
		});

		const resp = await request(app)
			.post("/reservations")
			.set(auth(user))
			.send(
				bookingBody(table, {
					reservationDatetime:
						cancelled.reservationDatetime.toISOString(),
				}),
			);

		expect(resp.status).toBe(201);
	});
});

describe("POST /reservations/register-and-create", () => {
	it("201: creates a user and a reservation without a token", async () => {
		const table = await createTable();

		const resp = await request(app)
			.post("/reservations/register-and-create")
			.send(guestBody(table));

		expect(resp.status).toBe(201);
		expect(resp.body.user.email).toBe("new.guest@example.com");
		expect(resp.body.status).toBe("active");

		const user = await User.findOne({
			where: { email: "new.guest@example.com" },
		});
		expect(user).not.toBeNull();
		expect(user.passwordHash).not.toBe("password123");

		const saved = await Reservation.findByPk(resp.body.id);
		expect(saved.userId).toBe(user.id);
		expect(saved.tableId).toBe(table.id);
	});

	it("201: the new user can log in with the given password", async () => {
		const table = await createTable();

		await request(app)
			.post("/reservations/register-and-create")
			.send(guestBody(table));
		const login = await request(app)
			.post("/auth/login")
			.send({ email: "new.guest@example.com", password: "password123" });

		expect(login.status).toBe(200);
	});
});

describe("GET /reservations", () => {
	it("200: admin gets a list with user and table", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();
		const table = await createTable();

		await createReservation(user, table, {
			reservationDatetime: new Date(Date.now() + 24 * 60 * 60 * 1000),
		});
		await createReservation(user, table, {
			reservationDatetime: new Date(Date.now() + 72 * 60 * 60 * 1000),
		});
		const deleted = await createReservation(user, table, {
			reservationDatetime: new Date(Date.now() + 120 * 60 * 60 * 1000),
		});
		await deleted.destroy();

		const resp = await request(app)
			.get("/reservations?limit=1&page=2")
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body.data).toHaveLength(1);
		expect(resp.body.data[0].user.email).toBe(user.email);
		expect(resp.body.data[0].table.tableNumber).toBe(table.tableNumber);
		expect(resp.body.pagination).toEqual({
			totalItems: 2,
			totalPages: 2,
			currentPage: 2,
			limit: 1,
		});
	});
});

describe("GET /reservations/:id", () => {
	it("200: owner gets own reservation with user and table", async () => {
		const user = await createUser();
		const table = await createTable();
		const reservation = await createReservation(user, table);

		const resp = await request(app)
			.get(`/reservations/${reservation.id}`)
			.set(auth(user));

		expect(resp.status).toBe(200);
		expect(resp.body.id).toBe(reservation.id);
		expect(resp.body.user.email).toBe(user.email);
		expect(resp.body.table.tableNumber).toBe(table.tableNumber);
		expect(resp.body.table.tableType.name).toBeDefined();
	});

	it("200: admin gets someone else's reservation", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();
		const reservation = await createReservation(user, await createTable());

		const resp = await request(app)
			.get(`/reservations/${reservation.id}`)
			.set(auth(admin));

		expect(resp.status).toBe(200);
	});
});

describe("PATCH /reservations/:id", () => {
	it("200: owner cancels a future reservation", async () => {
		const user = await createUser();
		const reservation = await createReservation(user, await createTable());

		const resp = await request(app)
			.patch(`/reservations/${reservation.id}/cancel`)
			.set(auth(user));

		expect(resp.status).toBe(200);
		expect(resp.body.status).toBe("cancelled");
		expect((await Reservation.findByPk(reservation.id)).status).toBe(
			"cancelled",
		);
	});

	it("200: the slot becomes free after cancelling", async () => {
		const user = await createUser();
		const other = await createUser();
		const table = await createTable();
		const reservation = await createReservation(user, table);

		await request(app)
			.patch(`/reservations/${reservation.id}/cancel`)
			.set(auth(user));
		const resp = await request(app)
			.post("/reservations")
			.set(auth(other))
			.send(
				bookingBody(table, {
					reservationDatetime:
						reservation.reservationDatetime.toISOString(),
				}),
			);

		expect(resp.status).toBe(201);
	});

	it("200: admin cancels someone else's reservation", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();
		const table = await createTable();
		const future = await createReservation(user, table);
		const started = await createReservation(user, table, {
			reservationDatetime: new Date(Date.now() - 60 * 60 * 1000),
		});

		const first = await request(app)
			.patch(`/reservations/${future.id}/cancel`)
			.set(auth(admin));
		const second = await request(app)
			.patch(`/reservations/${started.id}/cancel`)
			.set(auth(admin));

		expect(first.status).toBe(200);
		expect(second.status).toBe(200);
	});
});

describe("DELETE /reservations/:id", () => {
	it("200: owner soft-deletes own reservation together with its review", async () => {
		const user = await createUser();
		const other = await createUser();
		const table = await createTable();
		const reservation = await createReservation(user, table, {
			status: "completed",
			reservationDatetime: new Date(Date.now() - 24 * 60 * 60 * 1000),
		});
		await Review.create({
			userId: user.id,
			reservationId: reservation.id,
			rating: 5,
		});
		const otherReservation = await createReservation(other, table, {
			reservationDatetime: new Date(Date.now() + 72 * 60 * 60 * 1000),
		});

		const resp = await request(app)
			.delete(`/reservations/${reservation.id}`)
			.set(auth(user));

		expect(resp.status).toBe(200);
		expect(await Reservation.findByPk(reservation.id)).toBeNull();
		expect(await Review.count()).toBe(0);

		const deleted = await Reservation.findByPk(reservation.id, {
			paranoid: false,
		});
		expect(deleted.deletedAt).not.toBeNull();
		expect(await Reservation.findByPk(otherReservation.id)).not.toBeNull();
	});

	it("200: admin deletes someone else's reservation", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();
		const reservation = await createReservation(user, await createTable());

		const resp = await request(app)
			.delete(`/reservations/${reservation.id}`)
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(await Reservation.findByPk(reservation.id)).toBeNull();
	});
});
