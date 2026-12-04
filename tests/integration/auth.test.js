import { describe, it, expect } from "vitest";
import request from "supertest";
import jwt from "jsonwebtoken";
import { app } from "../../../src/app.js";
import { User } from "../../../src/models/index.js";
import { hashToken } from "../../../src/utils/token.js";

const validUser = {
	name: "Valeriia",
	email: "valeriia@example.com",
	phone: "+380501234567",
	password: "password123!",
};

async function register(overrides = {}) {
	return await request(app)
		.post("/auth/register")
		.send({ ...validUser, ...overrides });
}

async function registerAndLogin() {
	const registered = await register();
	const resp = await request(app)
		.post("/auth/login")
		.send({ email: validUser.email, password: validUser.password });
	return { ...resp.body, userId: registered.body.id };
}

describe("POST /auth/register", () => {
	it("201: create user", async () => {
		const resp = await register();

		expect(resp.status).toBe(201);
		expect(resp.body).toEqual({
			id: expect.any(String),
			name: validUser.name,
			email: validUser.email,
			phone: validUser.phone,
		});

		const user = await User.findByPk(resp.body.id);
		expect(user).not.toBeNull();
		expect(user.email).toBe(validUser.email);
		expect(user.name).toBe(validUser.name);
		expect(user.phone).toBe(validUser.phone);
		expect(user.passwordHash).toBeTruthy();
		expect(user.passwordHash).not.toBe(validUser.password);
	});

	it("201: normalize name and email", async () => {
		const resp = await register({
			name: "    Olena     ",
			email: "    Olena@Example.COM    ",
		});

		expect(resp.status).toBe(201);
		expect(resp.body.email).toBe("olena@example.com");
		expect(resp.body.name).toBe("Olena");

		const user = await User.findByPk(resp.body.id);
		expect(user.email).toBe("olena@example.com");
		expect(user.name).toBe("Olena");
	});
});

describe("POST /auth/login", () => {
	it("200: return tokens", async () => {
		const registered = await register();
		const resp = await request(app)
			.post("/auth/login")
			.send({ email: validUser.email, password: validUser.password });

		expect(resp.status).toBe(200);
		expect(typeof resp.body.accessToken).toBe("string");
		expect(typeof resp.body.refreshToken).toBe("string");

		const user = await User.findByPk(registered.body.id);
		expect(user.refreshToken).toBe(hashToken(resp.body.refreshToken));
		expect(user.refreshToken).not.toBe(resp.body.refreshToken);
	});

	it("200: email case-insensitive and space-insensitive", async () => {
		await register();
		const resp = await request(app).post("/auth/login").send({
			email: "  VALERIIA@example.com ",
			password: validUser.password,
		});

		expect(resp.status).toBe(200);
	});
});

describe("GET /auth/profile", () => {
	it("200: return profile", async () => {
		const { accessToken, userId } = await registerAndLogin();

		const resp = await request(app)
			.get("/auth/profile")
			.set("Authorization", `Bearer ${accessToken}`);

		expect(resp.status).toBe(200);
		expect(resp.body).toMatchObject({
			id: userId,
			email: validUser.email,
			name: validUser.name,
			phone: validUser.phone,
		});
		expect(resp.body.role).toBeDefined();
		expect(resp.body.passwordHash).toBeUndefined();
		expect(resp.body.refreshToken).toBeUndefined();
	});
});

describe("POST /auth/refresh", () => {
	it("200: issues a new pair of tokens", async () => {
		const { refreshToken, userId } = await registerAndLogin();

		const resp = await request(app)
			.post("/auth/refresh")
			.send({ refreshToken });

		expect(resp.status).toBe(200);
		expect(typeof resp.body.accessToken).toBe("string");
		expect(typeof resp.body.refreshToken).toBe("string");

		const user = await User.findByPk(userId);
		expect(user.refreshToken).toBe(hashToken(resp.body.refreshToken));
	});
});

describe("POST /auth/logout", () => {
	it("200: logout", async () => {
		const { refreshToken, userId } = await registerAndLogin();

		const resp = await request(app)
			.post("/auth/logout")
			.send({ refreshToken });

		expect(resp.status).toBe(200);
		expect(resp.body.message).toBe("Logged out successfully");

		const user = await User.findByPk(userId);
		expect(user.refreshToken).toBeNull();

		const refreshAfter = await request(app)
			.post("/auth/refresh")
			.send({ refreshToken });
		expect(refreshAfter.status).toBe(401);
	});
});
