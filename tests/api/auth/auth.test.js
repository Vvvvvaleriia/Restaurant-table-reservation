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

	it("400: empty body", async () => {
		const resp = await request(app).post("/auth/register").send({});

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid or empty request body");
		expect(await User.count()).toBe(0);
	});

	it("400: extra field in the body", async () => {
		const resp = await register({ role: "admin" });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid or empty request body");
		expect(await User.count()).toBe(0);
	});

	it("400: required field is missing", async () => {
		const { phone, ...withoutPhone } = validUser;
		const resp = await request(app)
			.post("/auth/register")
			.send(withoutPhone);

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(
			"Name, email, phone and password are required",
		);
		expect(await User.count()).toBe(0);
	});

	it("400: body is not an object", async () => {
		const resp = await request(app).post("/auth/register").send([1, 2, 3]);

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Request body must be an object");
		expect(await User.count()).toBe(0);
	});

	it.each([
		["name", { name: "   " }, "Name must be a non-empty string"],
		["email", { email: "not-an-email" }, "Invalid email"],
		["phone", { phone: "abc" }, "Invalid phone"],
		[
			"password (too short)",
			{ password: "short" },
			"Password must be between 8 and 72 characters",
		],
		[
			"password (too long)",
			{ password: "a".repeat(73) },
			"Password must be between 8 and 72 characters",
		],
	])("400: invalid field %s", async (_label, override, message) => {
		const resp = await register(override);

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(message);
		expect(await User.count()).toBe(0);
	});

	it("409: email already exists", async () => {
		await register();
		const resp = await register();

		expect(resp.status).toBe(409);
		expect(resp.body.message).toBe("Email already exists");
		expect(await User.count()).toBe(1);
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

	it("400: empty body", async () => {
		const resp = await request(app).post("/auth/login").send({});

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid or empty request body");
	});

	it("400: no password", async () => {
		const resp = await request(app)
			.post("/auth/login")
			.send({ email: validUser.email });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Email and password are required");
	});

	it("400: extra field", async () => {
		const resp = await request(app)
			.post("/auth/login")
			.send({ email: validUser.email, password: "x", extra: 1 });

		expect(resp.status).toBe(400);
	});

	it("401: invalid password", async () => {
		const registered = await register();
		const resp = await request(app)
			.post("/auth/login")
			.send({ email: validUser.email, password: "wrong-password" });

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Invalid email or password");

		const user = await User.findByPk(registered.body.id);
		expect(user.refreshToken).toBeNull();
	});

	it("401: user not found", async () => {
		const resp = await request(app)
			.post("/auth/login")
			.send({ email: "nobody@example.com", password: "password123" });

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Invalid email or password");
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

	it("401: untitled Authorization", async () => {
		const resp = await request(app).get("/auth/profile");

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Access token is required");
	});

	it("401: counterfeit token", async () => {
		const resp = await request(app)
			.get("/auth/profile")
			.set("Authorization", "Bearer not.a.token");

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Invalid access token");
	});

	it("401: token expired", async () => {
		const expired = jwt.sign(
			{ id: "00000000-0000-4000-8000-000000000000", role: "user" },
			process.env.JWT_ACCESS_SECRET,
			{ expiresIn: -10 },
		);

		const resp = await request(app)
			.get("/auth/profile")
			.set("Authorization", `Bearer ${expired}`);

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Access token expired");
	});

	it("404: token is valid, but the user does not exist", async () => {
		const token = jwt.sign(
			{ id: "00000000-0000-4000-8000-000000000000", role: "user" },
			process.env.JWT_ACCESS_SECRET,
			{ expiresIn: "15m" },
		);

		const resp = await request(app)
			.get("/auth/profile")
			.set("Authorization", `Bearer ${token}`);

		expect(resp.status).toBe(404);
		expect(resp.body.message).toBe("User not found");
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

	it("400: no refresh token", async () => {
		const resp = await request(app).post("/auth/refresh").send({});

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Refresh token is required");
	});

	it("400: refresh token is not a string", async () => {
		const resp = await request(app)
			.post("/auth/refresh")
			.send({ refreshToken: 123 });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Refresh token is required");
	});

	it("401: forged refresh token", async () => {
		const resp = await request(app)
			.post("/auth/refresh")
			.send({ refreshToken: "garbage" });

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Invalid or expired refresh token");
	});

	it("401: token is signed correctly, but it is not in the database", async () => {
		await register();
		const fake = jwt.sign(
			{ id: "00000000-0000-4000-8000-000000000000" },
			process.env.JWT_REFRESH_SECRET,
			{ expiresIn: "7d" },
		);

		const resp = await request(app)
			.post("/auth/refresh")
			.send({ refreshToken: fake });

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Invalid refresh token");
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

	it("400: no refresh token", async () => {
		const resp = await request(app).post("/auth/logout").send({});

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Refresh token is required");
	});

	it("401: unknown token", async () => {
		const resp = await request(app)
			.post("/auth/logout")
			.send({ refreshToken: "unknown-token" });

		expect(resp.status).toBe(401);
		expect(resp.body.message).toBe("Invalid refresh token");
	});

	it("401: repeated logout with the same token", async () => {
		const { refreshToken } = await registerAndLogin();

		await request(app).post("/auth/logout").send({ refreshToken });
		const resp = await request(app)
			.post("/auth/logout")
			.send({ refreshToken });

		expect(resp.status).toBe(401);
	});
});
