import request from "supertest";
import { app } from "../../src/app.js";
import { createAccessToken } from "../../src/utils/token.js";

export const validUser = {
	name: "Valeriia",
	email: "valeriia@example.com",
	phone: "+380501234567",
	password: "password123!",
};

export async function register(overrides = {}) {
	return await request(app)
		.post("/auth/register")
		.send({ ...validUser, ...overrides });
}

export async function registerAndLogin() {
	const registered = await register();

	const resp = await request(app).post("/auth/login").send({
		email: validUser.email,
		password: validUser.password,
	});

	return { ...resp.body, userId: registered.body.id };
}

export function auth(user) {
	return {
		Authorization: `Bearer ${createAccessToken(user)}`,
	};
}
