import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../src/app.js";
import { createUser } from "../helpers/testHelpers.js";
import { auth } from "../helpers/authHelpers.js";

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
