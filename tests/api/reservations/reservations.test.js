import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../../src/app.js";
import { User } from "../../../src/models/user.js";
import { TableType } from "../../../src/models/tableType.js";
import { Table } from "../../../src/models/table.js";
import { Reservation } from "../../../src/models/reservation.js";
import { Review } from "../../../src/models/review.js";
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

	it("400: empty body", async () => {
		const user = await createUser();

		const resp = await request(app)
			.post("/reservations")
			.set(auth(user))
			.send({});

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid or empty request body");
	});

	it("400: required field is missing", async () => {
		const user = await createUser();
		const table = await createTable();
		const { guests, ...withoutGuests } = bookingBody(table);

		const resp = await request(app)
			.post("/reservations")
			.set(auth(user))
			.send(withoutGuests);

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(
			"Reservation datetime, guests and table ID are required",
		);
	});

	it("400: extra field (status cannot be set on create)", async () => {
		const user = await createUser();
		const table = await createTable();

		const resp = await request(app)
			.post("/reservations")
			.set(auth(user))
			.send({ ...bookingBody(table), status: "completed" });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid or empty request body");
		expect(await Reservation.count()).toBe(0);
	});

	it.each([
		[
			"date is in the past",
			{
				reservationDatetime: new Date(
					Date.now() - 60 * 60 * 1000,
				).toISOString(),
			},
			"Reservation date and time must be in the future",
		],
		[
			"date is not a date",
			{ reservationDatetime: "tomorrow" },
			"Invalid reservation date and time",
		],
		["guests is 0", { guests: 0 }, "Guests must be a positive integer"],
		[
			"guests is a string",
			{ guests: "2" },
			"Guests must be a positive integer",
		],
		["tableId is not a uuid", { tableId: "abc" }, "Invalid table ID"],
		[
			"guests exceed table seats",
			{ guests: 5 },
			"Number of guests exceeds table capacity",
		],
	])("400: %s", async (_label, override, message) => {
		const user = await createUser();
		const table = await createTable(4);

		const resp = await request(app)
			.post("/reservations")
			.set(auth(user))
			.send(bookingBody(table, override));

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(message);
		expect(await Reservation.count()).toBe(0);
	});

	it("401: no token", async () => {
		const resp = await request(app).post("/reservations").send({});

		expect(resp.status).toBe(401);
	});

	it("404: table does not exist or is soft-deleted", async () => {
		const user = await createUser();
		const table = await createTable();
		await table.destroy();

		const missing = await request(app)
			.post("/reservations")
			.set(auth(user))
			.send(bookingBody(table, { tableId: NON_EXISTENT_ID }));
		const deleted = await request(app)
			.post("/reservations")
			.set(auth(user))
			.send(bookingBody(table));

		expect(missing.status).toBe(404);
		expect(missing.body.message).toBe("Table not found");
		expect(deleted.status).toBe(404);
	});

	it("404: user from the token was deleted", async () => {
		const user = await createUser();
		const table = await createTable();
		const headers = auth(user);
		await user.destroy();

		const resp = await request(app)
			.post("/reservations")
			.set(headers)
			.send(bookingBody(table));

		expect(resp.status).toBe(404);
		expect(resp.body.message).toBe("User not found");
	});

	it("409: table is occupied within 2 hours of another active reservation", async () => {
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
						start + 60 * 60 * 1000,
					).toISOString(),
				}),
			);

		expect(resp.status).toBe(409);
		expect(resp.body.message).toBe(
			"This table has active reservation for this time",
		);
		expect(await Reservation.count()).toBe(1);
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

	it("400: empty body or missing parts", async () => {
		const table = await createTable();

		const empty = await request(app)
			.post("/reservations/register-and-create")
			.send({});
		const noUser = await request(app)
			.post("/reservations/register-and-create")
			.send({ reservationData: bookingBody(table) });

		expect(empty.status).toBe(400);
		expect(empty.body.message).toBe("Invalid or empty request body");
		expect(noUser.status).toBe(400);
		expect(noUser.body.message).toBe(
			"User data and reservation data are required",
		);
	});

	it.each([
		["email is invalid", { email: "not-an-email" }, "Invalid email"],
		[
			"password is too short",
			{ password: "short" },
			"Password must be between 8 and 72 characters",
		],
	])("400: %s, nothing is created", async (_label, override, message) => {
		const table = await createTable();
		const body = guestBody(table);
		body.userData = { ...body.userData, ...override };

		const resp = await request(app)
			.post("/reservations/register-and-create")
			.send(body);

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(message);
		expect(await User.count()).toBe(0);
		expect(await Reservation.count()).toBe(0);
	});

	it("409: email already exists", async () => {
		await createUser({ email: "new.guest@example.com" });
		const table = await createTable();

		const resp = await request(app)
			.post("/reservations/register-and-create")
			.send(guestBody(table));

		expect(resp.status).toBe(409);
		expect(resp.body.message).toBe("Email already exists");
		expect(await Reservation.count()).toBe(0);
	});

	it("no user is created when the reservation part fails, rollback", async () => {
		const owner = await createUser();
		const table = await createTable(4);
		const existing = await createReservation(owner, table);

		const occupied = await request(app)
			.post("/reservations/register-and-create")
			.send(
				guestBody(table, {
					reservationData: bookingBody(table, {
						reservationDatetime:
							existing.reservationDatetime.toISOString(),
					}),
				}),
			);
		const noTable = await request(app)
			.post("/reservations/register-and-create")
			.send(
				guestBody(table, {
					reservationData: bookingBody(table, {
						tableId: NON_EXISTENT_ID,
					}),
				}),
			);
		const tooMany = await request(app)
			.post("/reservations/register-and-create")
			.send(
				guestBody(table, {
					reservationData: bookingBody(table, { guests: 5 }),
				}),
			);

		expect(occupied.status).toBe(409);
		expect(noTable.status).toBe(404);
		expect(tooMany.status).toBe(400);
		expect(await User.count()).toBe(1);
		expect(await Reservation.count()).toBe(1);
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

	it.each([["limit=0"], ["limit=101"], ["page=0"], ["page=abc"]])(
		"400: invalid pagination (%s)",
		async (query) => {
			const admin = await createUser({ role: "admin" });

			const resp = await request(app)
				.get(`/reservations?${query}`)
				.set(auth(admin));

			expect(resp.status).toBe(400);
		},
	);

	it("401: no token", async () => {
		const resp = await request(app).get("/reservations");

		expect(resp.status).toBe(401);
	});

	it("403: regular user is not allowed", async () => {
		const user = await createUser();

		const resp = await request(app).get("/reservations").set(auth(user));

		expect(resp.status).toBe(403);
		expect(resp.body.message).toBe("Access denied. Admin only");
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

	it("400: invalid uuid", async () => {
		const user = await createUser();

		const resp = await request(app)
			.get("/reservations/not-a-uuid")
			.set(auth(user));

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid UUID");
	});

	it("401: no token", async () => {
		const resp = await request(app).get(`/reservations/${NON_EXISTENT_ID}`);

		expect(resp.status).toBe(401);
	});

	it("403: user cannot see someone else's reservation", async () => {
		const user = await createUser();
		const other = await createUser();
		const reservation = await createReservation(other, await createTable());

		const resp = await request(app)
			.get(`/reservations/${reservation.id}`)
			.set(auth(user));

		expect(resp.status).toBe(403);
		expect(resp.body.message).toBe("Access denied");
	});

	it("404: reservation does not exist or is soft-deleted", async () => {
		const user = await createUser();
		const reservation = await createReservation(user, await createTable());
		await reservation.destroy();

		const missing = await request(app)
			.get(`/reservations/${NON_EXISTENT_ID}`)
			.set(auth(user));
		const deleted = await request(app)
			.get(`/reservations/${reservation.id}`)
			.set(auth(user));

		expect(missing.status).toBe(404);
		expect(missing.body.message).toBe("Reservation not found");
		expect(deleted.status).toBe(404);
	});
});

describe("PUT /reservations/:id", () => {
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

	it("409: regular user cannot cancel a started reservation", async () => {
		const user = await createUser();
		const reservation = await createReservation(user, await createTable(), {
			reservationDatetime: new Date(Date.now() - 60 * 60 * 1000),
		});

		const resp = await request(app)
			.patch(`/reservations/${reservation.id}/cancel`)
			.set(auth(user));

		expect(resp.status).toBe(409);
		expect(resp.body.message).toBe(
			"Reservation has already started or passed",
		);
		expect((await Reservation.findByPk(reservation.id)).status).toBe(
			"active",
		);
	});

	it.each([["cancelled"], ["completed"]])(
		"409: reservation with status %s cannot be cancelled",
		async (status) => {
			const user = await createUser();
			const reservation = await createReservation(
				user,
				await createTable(),
				{ status },
			);

			const resp = await request(app)
				.patch(`/reservations/${reservation.id}/cancel`)
				.set(auth(user));

			expect(resp.status).toBe(409);
			expect(resp.body.message).toBe("Reservation can't be cancelled");
		},
	);

	it("401: no token", async () => {
		const resp = await request(app).patch(
			`/reservations/${NON_EXISTENT_ID}/cancel`,
		);

		expect(resp.status).toBe(401);
	});

	it("403: user cannot cancel someone else's reservation", async () => {
		const user = await createUser();
		const other = await createUser();
		const reservation = await createReservation(other, await createTable());

		const resp = await request(app)
			.patch(`/reservations/${reservation.id}/cancel`)
			.set(auth(user));

		expect(resp.status).toBe(403);
		expect((await Reservation.findByPk(reservation.id)).status).toBe(
			"active",
		);
	});

	it("404: reservation does not exist", async () => {
		const user = await createUser();

		const resp = await request(app)
			.patch(`/reservations/${NON_EXISTENT_ID}/cancel`)
			.set(auth(user));

		expect(resp.status).toBe(404);
		expect(resp.body.message).toBe("Reservation not found");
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

	it("401: no token", async () => {
		const resp = await request(app).delete(
			`/reservations/${NON_EXISTENT_ID}`,
		);

		expect(resp.status).toBe(401);
	});

	it("403: user cannot delete someone else's reservation", async () => {
		const user = await createUser();
		const other = await createUser();
		const reservation = await createReservation(other, await createTable());

		const resp = await request(app)
			.delete(`/reservations/${reservation.id}`)
			.set(auth(user));

		expect(resp.status).toBe(403);
		expect(await Reservation.findByPk(reservation.id)).not.toBeNull();
	});

	it("404: reservation does not exist or was already deleted", async () => {
		const user = await createUser();
		const reservation = await createReservation(user, await createTable());

		const missing = await request(app)
			.delete(`/reservations/${NON_EXISTENT_ID}`)
			.set(auth(user));
		await request(app)
			.delete(`/reservations/${reservation.id}`)
			.set(auth(user));
		const again = await request(app)
			.delete(`/reservations/${reservation.id}`)
			.set(auth(user));

		expect(missing.status).toBe(404);
		expect(again.status).toBe(404);
	});
});
