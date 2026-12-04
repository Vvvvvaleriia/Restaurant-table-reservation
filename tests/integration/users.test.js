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
import {
	createAccessToken,
	createRefreshToken,
	hashToken,
} from "../../../src/utils/token.js";

let counter = 0;

async function createUser(overrides = {}) {
	counter += 1;
	return await User.create({
		name: "User",
		email: `user${counter}@example.com`,
		phone: "+380501234567",
		passwordHash: "x".repeat(60),
		...overrides,
	});
}

async function createTable() {
	counter += 1;

	const tableType = await TableType.create({
		name: `Type ${counter}`,
		markup: 0,
	});

	return await Table.create({
		tableNumber: counter,
		seats: 4,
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

async function createReview(user, reservation) {
	return await Review.create({
		userId: user.id,
		reservationId: reservation.id,
		rating: 5,
		comment: "Great",
	});
}

function auth(user) {
	return { Authorization: `Bearer ${createAccessToken(user)}` };
}

describe("GET /users", () => {
	it("200: admin gets the list of users", async () => {
		const admin = await createUser({ role: "admin" });
		await createUser();
		await createUser();

		const resp = await request(app).get("/users").set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body.data).toHaveLength(3);
		expect(resp.body.pagination).toEqual({
			totalItems: 3,
			totalPages: 1,
			currentPage: 1,
			limit: 10,
		});

		for (const user of resp.body.data) {
			expect(user.passwordHash).toBeUndefined();
			expect(user.refreshToken).toBeUndefined();
		}
	});

	it("200: pagination returns the requested page", async () => {
		const admin = await createUser({ role: "admin" });
		await createUser();
		await createUser();

		const resp = await request(app)
			.get("/users?limit=2&page=2")
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body.data).toHaveLength(1);
		expect(resp.body.pagination).toEqual({
			totalItems: 3,
			totalPages: 2,
			currentPage: 2,
			limit: 2,
		});
	});

	it("200: soft-deleted users are not in the list", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();
		await user.destroy();

		const resp = await request(app).get("/users").set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body.pagination.totalItems).toBe(1);
	});
});

describe("GET /users/:id", () => {
	it("200: admin gets any user", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();

		const resp = await request(app)
			.get(`/users/${user.id}`)
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body).toMatchObject({
			id: user.id,
			name: user.name,
			email: user.email,
			phone: user.phone,
		});
		expect(resp.body.passwordHash).toBeUndefined();
		expect(resp.body.refreshToken).toBeUndefined();
	});
});

describe("PUT /users/:id", () => {
	it("200: owner updates own data", async () => {
		const user = await createUser();

		const resp = await request(app)
			.put(`/users/${user.id}`)
			.set(auth(user))
			.send({
				name: "  New Name  ",
				email: "  NEW@Example.com ",
				phone: "+380671112233",
			});

		expect(resp.status).toBe(200);
		expect(resp.body).toEqual({
			id: user.id,
			name: "New Name",
			email: "new@example.com",
			phone: "+380671112233",
		});

		const saved = await User.findByPk(user.id);
		expect(saved.name).toBe("New Name");
		expect(saved.email).toBe("new@example.com");
		expect(saved.phone).toBe("+380671112233");
	});

	it("200: partial update changes only the given field", async () => {
		const user = await createUser();

		const resp = await request(app)
			.put(`/users/${user.id}`)
			.set(auth(user))
			.send({ name: "Only Name" });

		expect(resp.status).toBe(200);

		const saved = await User.findByPk(user.id);
		expect(saved.name).toBe("Only Name");
		expect(saved.email).toBe(user.email);
		expect(saved.phone).toBe(user.phone);
	});

	it("200: own email is allowed", async () => {
		const user = await createUser();

		const resp = await request(app)
			.put(`/users/${user.id}`)
			.set(auth(user))
			.send({ email: user.email });

		expect(resp.status).toBe(200);
	});

	it("200: admin updates another user", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();

		const resp = await request(app)
			.put(`/users/${user.id}`)
			.set(auth(admin))
			.send({ name: "Changed By Admin" });

		expect(resp.status).toBe(200);

		const saved = await User.findByPk(user.id);
		expect(saved.name).toBe("Changed By Admin");
	});
});

describe("DELETE /users/:id", () => {
	it("200: owner deletes own account", async () => {
		const user = await createUser();

		const resp = await request(app)
			.delete(`/users/${user.id}`)
			.set(auth(user));

		expect(resp.status).toBe(200);
		expect(resp.body.message).toBeDefined();

		expect(await User.findByPk(user.id)).toBeNull();

		const deleted = await User.findByPk(user.id, { paranoid: false });
		expect(deleted).not.toBeNull();
		expect(deleted.deletedAt).not.toBeNull();
	});

	it("200: admin deletes another user", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();

		const resp = await request(app)
			.delete(`/users/${user.id}`)
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(await User.findByPk(user.id)).toBeNull();
	});

	it("200: cancels active reservations and deletes reviews of the user", async () => {
		const user = await createUser();
		const table = await createTable();

		const active = await createReservation(user, table);
		const completed = await createReservation(user, table, {
			status: "completed",
			reservationDatetime: new Date(Date.now() - 24 * 60 * 60 * 1000),
		});
		await createReview(user, completed);

		const resp = await request(app)
			.delete(`/users/${user.id}`)
			.set(auth(user));

		expect(resp.status).toBe(200);

		const activeAfter = await Reservation.findByPk(active.id);
		expect(activeAfter.status).toBe("cancelled");

		const completedAfter = await Reservation.findByPk(completed.id);
		expect(completedAfter.status).toBe("completed");

		expect(await Review.count({ where: { userId: user.id } })).toBe(0);
	});

	it("200: does not touch reservations and reviews of other users", async () => {
		const user = await createUser();
		const other = await createUser();
		const table = await createTable();

		const otherActive = await createReservation(other, table, {
			reservationDatetime: new Date(Date.now() + 48 * 60 * 60 * 1000),
		});
		const otherCompleted = await createReservation(other, table, {
			status: "completed",
			reservationDatetime: new Date(Date.now() - 48 * 60 * 60 * 1000),
		});
		const otherReview = await createReview(other, otherCompleted);

		const resp = await request(app)
			.delete(`/users/${user.id}`)
			.set(auth(user));

		expect(resp.status).toBe(200);

		const activeAfter = await Reservation.findByPk(otherActive.id);
		expect(activeAfter.status).toBe("active");
		expect(await Review.findByPk(otherReview.id)).not.toBeNull();
	});

	it("200: refresh token of the deleted user stops working", async () => {
		const user = await createUser();
		const refreshToken = createRefreshToken(user);
		await user.update({ refreshToken: hashToken(refreshToken) });

		const resp = await request(app)
			.delete(`/users/${user.id}`)
			.set(auth(user));
		expect(resp.status).toBe(200);

		const refresh = await request(app)
			.post("/auth/refresh")
			.send({ refreshToken });

		expect(refresh.status).toBe(401);
	});
});
