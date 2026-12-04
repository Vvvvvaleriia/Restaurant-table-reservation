import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../../src/app.js";
import { User } from "../../../src/models/user.js";
import { Table } from "../../../src/models/table.js";
import { TableType } from "../../../src/models/tableType.js";
import { Reservation } from "../../../src/models/reservation.js";
import { Review } from "../../../src/models/review.js";
import {
	createAccessToken,
	createRefreshToken,
	hashToken,
} from "../../../src/utils/token.js";

const NON_EXISTENT_ID = "00000000-0000-4000-8000-000000000000";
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

	it.each([
		["limit=0"],
		["limit=101"],
		["limit=abc"],
		["page=0"],
		["page=abc"],
		["page=1.5"],
	])("400: invalid pagination (%s)", async (query) => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app).get(`/users?${query}`).set(auth(admin));

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(
			"Limit must be 1-100 and page must be a positive integer",
		);
	});

	it("401: no token", async () => {
		const resp = await request(app).get("/users");

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Access token is required");
	});

	it("403: regular user is not allowed", async () => {
		const user = await createUser();

		const resp = await request(app).get("/users").set(auth(user));

		expect(resp.status).toBe(403);
		expect(resp.body.message).toBe("Access denied. Admin only");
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

	it("400: invalid uuid", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.get("/users/not-a-uuid")
			.set(auth(admin));

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid UUID");
	});

	it("401: no token", async () => {
		const user = await createUser();

		const resp = await request(app).get(`/users/${user.id}`);

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Access token is required");
	});

	it("403: regular user cannot view another user", async () => {
		const user = await createUser();
		const other = await createUser();

		const resp = await request(app)
			.get(`/users/${other.id}`)
			.set(auth(user));

		expect(resp.status).toBe(403);
		expect(resp.body.message).toBe("Access denied. Admin only");
	});

	it("403: regular user cannot view own data here", async () => {
		const user = await createUser();

		const resp = await request(app)
			.get(`/users/${user.id}`)
			.set(auth(user));

		expect(resp.status).toBe(403);
		expect(resp.body.message).toBe("Access denied. Admin only");
	});

	it("403: regular user gets 403 for a nonexistent id", async () => {
		const user = await createUser();

		const resp = await request(app)
			.get(`/users/${NON_EXISTENT_ID}`)
			.set(auth(user));

		expect(resp.status).toBe(403);
	});

	it("404: admin requests a nonexistent user", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.get(`/users/${NON_EXISTENT_ID}`)
			.set(auth(admin));

		expect(resp.status).toBe(404);
		expect(resp.body.message).toBe("User not found");
	});

	it("404: admin requests a soft-deleted user", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();
		await user.destroy();

		const resp = await request(app)
			.get(`/users/${user.id}`)
			.set(auth(admin));

		expect(resp.status).toBe(404);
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

	it("400: empty body", async () => {
		const user = await createUser();

		const resp = await request(app)
			.put(`/users/${user.id}`)
			.set(auth(user))
			.send({});

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid or empty request body");
	});

	it("400: role cannot be changed", async () => {
		const user = await createUser();

		const resp = await request(app)
			.put(`/users/${user.id}`)
			.set(auth(user))
			.send({ role: "admin" });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid or empty request body");

		const saved = await User.findByPk(user.id);
		expect(saved.role).toBe("user");
	});

	it("400: body is not an object", async () => {
		const user = await createUser();

		const resp = await request(app)
			.put(`/users/${user.id}`)
			.set(auth(user))
			.send([1, 2, 3]);

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Request body must be an object");
	});

	it.each([
		["name", { name: "   " }, "Name must be a non-empty string"],
		["email", { email: "not-an-email" }, "Invalid email"],
		["phone", { phone: "abc" }, "Invalid phone"],
	])(
		"400: invalid %s, data is not changed",
		async (_label, body, message) => {
			const user = await createUser();

			const resp = await request(app)
				.put(`/users/${user.id}`)
				.set(auth(user))
				.send(body);

			expect(resp.status).toBe(400);
			expect(resp.body.message).toBe(message);

			const saved = await User.findByPk(user.id);
			expect(saved.name).toBe(user.name);
			expect(saved.email).toBe(user.email);
			expect(saved.phone).toBe(user.phone);
		},
	);

	it("400: invalid uuid", async () => {
		const user = await createUser();

		const resp = await request(app)
			.put("/users/not-a-uuid")
			.set(auth(user))
			.send({ name: "New Name" });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid UUID");
	});

	it("401: no token", async () => {
		const user = await createUser();

		const resp = await request(app)
			.put(`/users/${user.id}`)
			.send({ name: "New Name" });

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Access token is required");
	});

	it("403: user cannot update another user", async () => {
		const user = await createUser();
		const other = await createUser();

		const resp = await request(app)
			.put(`/users/${other.id}`)
			.set(auth(user))
			.send({ name: "Hacked Name" });

		expect(resp.status).toBe(403);
		expect(resp.body.message).toBe("Access denied");

		const saved = await User.findByPk(other.id);
		expect(saved.name).toBe(other.name);
	});

	it("404: admin updates a nonexistent user", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.put(`/users/${NON_EXISTENT_ID}`)
			.set(auth(admin))
			.send({ name: "New Name" });

		expect(resp.status).toBe(404);
		expect(resp.body.message).toBe("User not found");
	});

	it("409: email already taken by another user", async () => {
		const user = await createUser();
		const other = await createUser();

		const resp = await request(app)
			.put(`/users/${user.id}`)
			.set(auth(user))
			.send({ email: other.email });

		expect(resp.status).toBe(409);
		expect(resp.body.message).toBe("Email already exists");

		const saved = await User.findByPk(user.id);
		expect(saved.email).toBe(user.email);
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

	it("400: invalid uuid", async () => {
		const user = await createUser();

		const resp = await request(app)
			.delete("/users/not-a-uuid")
			.set(auth(user));

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid UUID");
	});

	it("401: no token", async () => {
		const user = await createUser();

		const resp = await request(app).delete(`/users/${user.id}`);

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Access token is required");
	});

	it("403: user cannot delete another user", async () => {
		const user = await createUser();
		const other = await createUser();

		const resp = await request(app)
			.delete(`/users/${other.id}`)
			.set(auth(user));

		expect(resp.status).toBe(403);
		expect(resp.body.message).toBe("Access denied");
		expect(await User.findByPk(other.id)).not.toBeNull();
	});

	it("404: admin deletes a nonexistent user", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.delete(`/users/${NON_EXISTENT_ID}`)
			.set(auth(admin));

		expect(resp.status).toBe(404);
		expect(resp.body.message).toBe("User not found");
	});

	it("404: second delete of the same user", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();

		await request(app).delete(`/users/${user.id}`).set(auth(admin));
		const resp = await request(app)
			.delete(`/users/${user.id}`)
			.set(auth(admin));

		expect(resp.status).toBe(404);
	});
});
