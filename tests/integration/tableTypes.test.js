import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../../src/app.js";
import { User, TableType, Table } from "../../../src/models/index.js";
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
	it("201: admin creates a table type", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.post("/tableTypes")
			.set(auth(admin))
			.send(validType);

		expect(resp.status).toBe(201);
		expect(resp.body).toMatchObject({
			id: expect.any(String),
			name: "VIP",
			description: "Private room",
		});

		expect(Number(resp.body.markup)).toBe(25.5);

		const saved = await TableType.findByPk(resp.body.id);
		expect(saved).not.toBeNull();
		expect(saved.name).toBe("VIP");
		expect(saved.description).toBe("Private room");
		expect(Number(saved.markup)).toBe(25.5);
	});

	it("201: name and description are trimmed", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.post("/tableTypes")
			.set(auth(admin))
			.send({
				name: "  VIP  ",
				description: "  Private room  ",
				markup: 0,
			});

		expect(resp.status).toBe(201);
		expect(resp.body.name).toBe("VIP");
		expect(resp.body.description).toBe("Private room");
	});

	it("201: description is optional", async () => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.post("/tableTypes")
			.set(auth(admin))
			.send({ name: "VIP", markup: 0 });

		expect(resp.status).toBe(201);
		expect(resp.body.description).toBeNull();
	});

	it("201: boundary markup values (0 and 100000) are allowed", async () => {
		const admin = await createUser({ role: "admin" });

		const zero = await request(app)
			.post("/tableTypes")
			.set(auth(admin))
			.send({ name: "Zero", markup: 0 });

		const max = await request(app)
			.post("/tableTypes")
			.set(auth(admin))
			.send({ name: "Max", markup: 100000 });

		expect(zero.status).toBe(201);
		expect(max.status).toBe(201);
	});
});

describe("GET /tableTypes", () => {
	it("200: get table types", async () => {
		for (let i = 0; i < 4; i += 1) {
			await createTableType();
		}

		const resp = await request(app).get("/tableTypes");

		expect(resp.status).toBe(200);
		expect(resp.body.data).toHaveLength(3);
		expect(resp.body.pagination).toEqual({
			totalItems: 4,
			totalPages: 2,
			currentPage: 1,
			limit: 3,
		});
	});

	it("200: second page returns the rest", async () => {
		for (let i = 0; i < 4; i += 1) {
			await createTableType();
		}

		const resp = await request(app).get("/tableTypes?page=2");

		expect(resp.status).toBe(200);
		expect(resp.body.data).toHaveLength(1);
		expect(resp.body.pagination.currentPage).toBe(2);
	});

	it("200: custom limit", async () => {
		await createTableType();
		await createTableType();

		const resp = await request(app).get("/tableTypes?limit=1");

		expect(resp.status).toBe(200);
		expect(resp.body.data).toHaveLength(1);
		expect(resp.body.pagination.totalPages).toBe(2);
	});

	it("200: newest first", async () => {
		const oldest = await createTableType({
			createdAt: new Date("2026-01-01"),
		});
		const middle = await createTableType({
			createdAt: new Date("2026-02-01"),
		});
		const newest = await createTableType({
			createdAt: new Date("2026-03-01"),
		});

		const resp = await request(app).get("/tableTypes");

		expect(resp.status).toBe(200);
		expect(resp.body.data.map((item) => item.id)).toEqual([
			newest.id,
			middle.id,
			oldest.id,
		]);
	});

	it("200: empty list", async () => {
		const resp = await request(app).get("/tableTypes");

		expect(resp.status).toBe(200);
		expect(resp.body.data).toEqual([]);
		expect(resp.body.pagination.totalItems).toBe(0);
	});
});

describe("GET /tableTypes/:id", () => {
	it("200: public, returns the table type", async () => {
		const type = await createTableType({
			name: "Terrace",
			description: "Outdoor",
			markup: 5,
		});

		const resp = await request(app).get(`/tableTypes/${type.id}`);

		expect(resp.status).toBe(200);
		expect(resp.body).toMatchObject({
			id: type.id,
			name: "Terrace",
			description: "Outdoor",
		});
		expect(Number(resp.body.markup)).toBe(5);
	});
});

describe("PUT /tableTypes/:id", () => {
	it("200: admin updates all fields", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();

		const resp = await request(app)
			.put(`/tableTypes/${type.id}`)
			.set(auth(admin))
			.send({
				name: "  New Name  ",
				description: "  New description  ",
				markup: 50,
			});

		expect(resp.status).toBe(200);
		expect(resp.body).toMatchObject({
			id: type.id,
			name: "New Name",
			description: "New description",
		});
		expect(Number(resp.body.markup)).toBe(50);

		const saved = await TableType.findByPk(type.id);
		expect(saved.name).toBe("New Name");
		expect(saved.description).toBe("New description");
		expect(Number(saved.markup)).toBe(50);
	});

	it("200: partial update changes only the given field", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();

		const resp = await request(app)
			.put(`/tableTypes/${type.id}`)
			.set(auth(admin))
			.send({ markup: 99 });

		expect(resp.status).toBe(200);

		const saved = await TableType.findByPk(type.id);
		expect(Number(saved.markup)).toBe(99);
		expect(saved.name).toBe(type.name);
		expect(saved.description).toBe(type.description);
	});

	it("200: description can be cleared with null", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();

		const resp = await request(app)
			.put(`/tableTypes/${type.id}`)
			.set(auth(admin))
			.send({ description: null });

		expect(resp.status).toBe(200);

		const saved = await TableType.findByPk(type.id);
		expect(saved.description).toBeNull();
	});
});

describe("DELETE /tableTypes/:id", () => {
	it("200: admin deletes a table type", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();

		const resp = await request(app)
			.delete(`/tableTypes/${type.id}`)
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(resp.body.message).toBeDefined();
		expect(await TableType.findByPk(type.id)).toBeNull();

		const afterGet = await request(app).get(`/tableTypes/${type.id}`);
		expect(afterGet.status).toBe(404);
	});

	it("200: type with only soft-deleted tables can be deleted", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType();
		const table = await createTable(type);
		await table.destroy();

		const resp = await request(app)
			.delete(`/tableTypes/${type.id}`)
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(await TableType.findByPk(type.id)).toBeNull();
	});

	it("201: name of a deleted type can be used again", async () => {
		const admin = await createUser({ role: "admin" });
		const type = await createTableType({ name: "VIP" });
		await type.destroy();

		const resp = await request(app)
			.post("/tableTypes")
			.set(auth(admin))
			.send({ name: "VIP", markup: 0 });

		expect(resp.status).toBe(201);
	});
});
