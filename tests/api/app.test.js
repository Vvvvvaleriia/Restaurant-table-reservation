import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../src/app.js";

describe("Application", () => {
	it("404: non-existent route", async () => {
		const resp = await request(app).get("/test");
		expect(resp.status).toBe(404);
	});

	it("400: incorrect JSON", async () => {
		const resp = await request(app)
			.post("/users/")
			.set("Content-Type", "application/json")
			.send('{"name": "Valeriia"');
		expect(resp.status).toBe(400);
	});
});
