import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../../src/app.js";
import { User } from "../../../src/models/index.js";
import { createAccessToken } from "../../../src/utils/token.js";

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

function auth(user) {
	return { Authorization: `Bearer ${createAccessToken(user)}` };
}

describe("GET /users", () => {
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
