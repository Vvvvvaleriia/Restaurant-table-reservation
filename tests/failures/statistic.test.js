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

function auth(user) {
	return {
		Authorization: `Bearer ${createAccessToken(user)}`,
	};
}

describe("GET admin/stats/table-type-stat", () => {
	it.each([
		{
			query: { to: "2026-01-31" },
			message: "from is required",
		},
		{
			query: { from: "2026-01-01" },
			message: "to is required",
		},
		{
			query: {
				from: "invalid",
				to: "2026-01-31",
			},
			message: "Invalid from date",
		},
		{
			query: {
				from: "2026-01-01",
				to: "invalid",
			},
			message: "Invalid to date",
		},
		{
			query: {
				from: "2026-02-01",
				to: "2026-01-01",
			},
			message: "'from' must not be later than 'to'",
		},
		{
			query: {
				from: "2026-01-01",
				to: "2026-01-31",
				minReservations: "0",
			},
			message: "minReservations must be a positive integer",
		},
		{
			query: {
				from: "2026-01-01",
				to: "2026-01-31",
				minReservations: "-1",
			},
			message: "minReservations must be a positive integer",
		},
		{
			query: {
				from: "2026-01-01",
				to: "2026-01-31",
				minReservations: "1.5",
			},
			message: "minReservations must be a positive integer",
		},
		{
			query: {
				from: "2026-01-01",
				to: "2026-01-31",
				minReservations: "abc",
			},
			message: "minReservations must be a positive integer",
		},
	])("400: invalid query parameters", async ({ query, message }) => {
		const admin = await createUser({ role: "admin" });

		const resp = await request(app)
			.get("/admin/stats/table-type-stat")
			.query(query)
			.set(auth(admin));

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(message);
	});

	it("401: no token", async () => {
		const resp = await request(app)
			.get("/admin/stats/table-type-stat")
			.query({
				from: "2026-01-01",
				to: "2026-01-31",
			});

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Access token is required");
	});

	it("403: regular user is not allowed", async () => {
		const user = await createUser();

		const resp = await request(app)
			.get("/admin/stats/table-type-stat")
			.query({
				from: "2026-01-01",
				to: "2026-01-31",
			})
			.set(auth(user));

		expect(resp.status).toBe(403);
		expect(resp.body.message).toBe("Access denied. Admin only");
	});
});

describe("GET /admin/stats/tables-without-reservations", () => {
	it("401: no token", async () => {
		const resp = await request(app).get(
			"/admin/stats/tables-without-reservations",
		);

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Access token is required");
	});

	it("403: regular user is not allowed", async () => {
		const user = await createUser();

		const resp = await request(app)
			.get("/admin/stats/tables-without-reservations")
			.set(auth(user));

		expect(resp.status).toBe(403);
		expect(resp.body.message).toBe("Access denied. Admin only");
	});
});
