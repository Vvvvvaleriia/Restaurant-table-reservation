import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../../src/app.js";
import { User, TableType, Table } from "../../../src/models/index.js";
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

async function createTableType(overrides = {}) {
	counter += 1;
	return await TableType.create({
		name: `Type ${counter}`,
		description: "Some description",
		markup: 10,
		...overrides,
	});
}

async function createTable(tableType) {
	counter += 1;
	return await Table.create({
		tableNumber: counter,
		seats: 4,
		tableTypeId: tableType.id,
	});
}

function auth(user) {
	return { Authorization: `Bearer ${createAccessToken(user)}` };
}

const validType = {
	name: "VIP",
	description: "Private room",
	markup: 25.5,
};

describe("POST /tableTypes", () => {
	it("400: empty body", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.post("/tableTypes")
			.set(auth(admin))
			.send({});

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid or empty request body");
		expect(await TableType.count()).toBe(0);
	});

	it("400: body is not an object", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.post("/tableTypes")
			.set(auth(admin))
			.send([1, 2, 3]);

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Request body must be an object");
	});

	it("400: extra field in the body", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.post("/tableTypes")
			.set(auth(admin))
			.send({ ...validType, color: "red" });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid or empty request body");
		expect(await TableType.count()).toBe(0);
	});

	it.each([
		["name", { markup: 10 }],
		["markup", { name: "VIP" }],
	])("400: required field %s is missing", async (_label, body) => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.post("/tableTypes")
			.set(auth(admin))
			.send(body);

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Name and markup are required");
		expect(await TableType.count()).toBe(0);
	});

	it.each([
		["name is blank", { name: "   " }, "Name must be a non-empty string"],
		[
			"name is not a string",
			{ name: 123 },
			"Name must be a non-empty string",
		],
		[
			"markup is negative",
			{ markup: -1 },
			"Markup must be a non-negative number",
		],
		[
			"markup is a string",
			{ markup: "10" },
			"Markup must be a non-negative number",
		],
		[
			"markup is null",
			{ markup: null },
			"Markup must be a non-negative number",
		],
		[
			"description is blank",
			{ description: "   " },
			"Description must be a string",
		],
		[
			"description is a number",
			{ description: 123 },
			"Description must be a string",
		],
	])("400: %s", async (_label, override, message) => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.post("/tableTypes")
			.set(auth(admin))
			.send({ ...validType, ...override });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(message);
		expect(await TableType.count()).toBe(0);
	});

	it.each([
		["name is too short", { name: "a" }],
		["name is too long", { name: "a".repeat(51) }],
		["markup is above the maximum", { markup: 100001 }],
		["description is too long", { description: "a".repeat(501) }],
	])("400: model validation, %s", async (_label, override) => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.post("/tableTypes")
			.set(auth(admin))
			.send({ ...validType, ...override });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Validation error");
		expect(await TableType.count()).toBe(0);
	});

	it("401: no token", async () => {
		const resp = await request(app).post("/tableTypes").send(validType);

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Access token is required");
	});

	it("403: regular user is not allowed", async () => {
		const user = await createUser();

		const resp = await request(app)
			.post("/tableTypes")
			.set(auth(user))
			.send(validType);

		expect(resp.status).toBe(403);
		expect(resp.body.message).toBe("Access denied. Admin only");
		expect(await TableType.count()).toBe(0);
	});

	it("409: name already exists", async () => {
		const admin = await createUser({ role: "admin" });
		await createTableType({ name: "VIP" });

		const resp = await request(app)
			.post("/tableTypes")
			.set(auth(admin))
			.send(validType);

		expect(resp.status).toBe(409);
		expect(resp.body.message).toBe(
			"Table type with this name already exists",
		);
		expect(await TableType.count()).toBe(1);
	});

	it("409: name already exists regardless of letter case", async () => {
		const admin = await createUser({ role: "admin" });
		await createTableType({ name: "VIP" });

		const resp = await request(app)
			.post("/tableTypes")
			.set(auth(admin))
			.send({ ...validType, name: "vip" });

		expect(resp.status).toBe(409);
		expect(resp.body.message).toBe(
			"Table type with this name already exists",
		);
		expect(await TableType.count()).toBe(1);
	});
});

describe("GET /tableTypes", () => {
	it.each([
		["limit=0"],
		["limit=101"],
		["limit=abc"],
		["page=0"],
		["page=abc"],
		["page=1.5"],
	])("400: invalid pagination (%s)", async (query) => {
		const resp = await request(app).get(`/tableTypes?${query}`);

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(
			"Limit must be 1-100 and page must be a positive integer",
		);
	});
});

describe("GET /tableTypes/:id", () => {
	it("400: invalid uuid", async () => {
		const resp = await request(app).get("/tableTypes/not-a-uuid");

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid UUID");
	});

	it("404: table type does not exist", async () => {
		const resp = await request(app).get(`/tableTypes/${NON_EXISTENT_ID}`);

		expect(resp.status).toBe(404);
		expect(resp.body.message).toBe("Table type not found");
	});
});

describe("PUT /tableTypes/:id", () => {
	it("400: empty body", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();

		const resp = await request(app)
			.put(`/tableTypes/${type.id}`)
			.set(auth(admin))
			.send({});

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid or empty request body");
	});

	it("400: body is not an object", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();

		const resp = await request(app)
			.put(`/tableTypes/${type.id}`)
			.set(auth(admin))
			.send([1, 2, 3]);

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Request body must be an object");
	});

	it("400: extra field in the body", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();

		const resp = await request(app)
			.put(`/tableTypes/${type.id}`)
			.set(auth(admin))
			.send({ color: "red" });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid or empty request body");
	});

	it.each([
		["name is blank", { name: "   " }, "Name must be a non-empty string"],
		[
			"markup is negative",
			{ markup: -5 },
			"Markup must be a non-negative number",
		],
		[
			"markup is a string",
			{ markup: "10" },
			"Markup must be a non-negative number",
		],
		[
			"description is blank",
			{ description: "   " },
			"Description must be a string",
		],
		[
			"description is a number",
			{ description: 123 },
			"Description must be a string",
		],
	])("400: %s, data is not changed", async (_label, body, message) => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();

		const resp = await request(app)
			.put(`/tableTypes/${type.id}`)
			.set(auth(admin))
			.send(body);

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(message);

		const saved = await TableType.findByPk(type.id);
		expect(saved.name).toBe(type.name);
		expect(saved.description).toBe(type.description);
		expect(Number(saved.markup)).toBe(Number(type.markup));
	});

	it.each([
		["name is too short", { name: "a" }],
		["name is too long", { name: "a".repeat(51) }],
		["markup is above the maximum", { markup: 100001 }],
		["description is too long", { description: "a".repeat(501) }],
	])("400: model validation, %s", async (_label, body) => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();

		const resp = await request(app)
			.put(`/tableTypes/${type.id}`)
			.set(auth(admin))
			.send(body);

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Validation error");

		const saved = await TableType.findByPk(type.id);
		expect(saved.name).toBe(type.name);
	});

	it("400: invalid uuid", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.put("/tableTypes/not-a-uuid")
			.set(auth(admin))
			.send({ name: "New Name" });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid UUID");
	});

	it("401: no token", async () => {
		const type = await createTableType();

		const resp = await request(app)
			.put(`/tableTypes/${type.id}`)
			.send({ name: "New Name" });

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Access token is required");
	});

	it("403: regular user is not allowed", async () => {
		const user = await createUser();
		const type = await createTableType();

		const resp = await request(app)
			.put(`/tableTypes/${type.id}`)
			.set(auth(user))
			.send({ name: "Hacked" });

		expect(resp.status).toBe(403);
		expect(resp.body.message).toBe("Access denied. Admin only");

		const saved = await TableType.findByPk(type.id);
		expect(saved.name).toBe(type.name);
	});

	it("404: table type does not exist", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.put(`/tableTypes/${NON_EXISTENT_ID}`)
			.set(auth(admin))
			.send({ name: "New Name" });

		expect(resp.status).toBe(404);
		expect(resp.body.message).toBe("Table type not found");
	});

	it("409: name already taken by another type", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();
		const other = await createTableType();

		const resp = await request(app)
			.put(`/tableTypes/${type.id}`)
			.set(auth(admin))
			.send({ name: other.name });

		expect(resp.status).toBe(409);
		expect(resp.body.message).toBe(
			"Table type with this name already exists",
		);

		const saved = await TableType.findByPk(type.id);
		expect(saved.name).toBe(type.name);
	});
});

describe("DELETE /tableTypes/:id", () => {
	it("400: invalid uuid", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.delete("/tableTypes/not-a-uuid")
			.set(auth(admin));

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid UUID");
	});

	it("401: no token", async () => {
		const type = await createTableType();

		const resp = await request(app).delete(`/tableTypes/${type.id}`);

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Access token is required");
	});

	it("403: regular user is not allowed", async () => {
		const user = await createUser();
		const type = await createTableType();

		const resp = await request(app)
			.delete(`/tableTypes/${type.id}`)
			.set(auth(user));

		expect(resp.status).toBe(403);
		expect(resp.body.message).toBe("Access denied. Admin only");
		expect(await TableType.findByPk(type.id)).not.toBeNull();
	});

	it("404: table type does not exist", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.delete(`/tableTypes/${NON_EXISTENT_ID}`)
			.set(auth(admin));

		expect(resp.status).toBe(404);
		expect(resp.body.message).toBe("Table type not found");
	});

	it("404: second delete of the same type", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();

		await request(app).delete(`/tableTypes/${type.id}`).set(auth(admin));
		const resp = await request(app)
			.delete(`/tableTypes/${type.id}`)
			.set(auth(admin));

		expect(resp.status).toBe(404);
	});

	it("409: type with tables cannot be deleted", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();
		await createTable(type);

		const resp = await request(app)
			.delete(`/tableTypes/${type.id}`)
			.set(auth(admin));

		expect(resp.status).toBe(409);
		expect(resp.body.message).toBe(
			"Cannot delete table type that has tables",
		);
		expect(await TableType.findByPk(type.id)).not.toBeNull();
	});
});
