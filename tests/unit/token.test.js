import { describe, it, expect } from "vitest";
import jwt from "jsonwebtoken";
import {
	createAccessToken,
	createRefreshToken,
	hashToken,
} from "../../src/utils/token.js";

describe("createAccessToken", () => {
	const user = {
		id: "550e8400-e29b-41d4-a716-446655440000",
		email: "test@gmail.com",
		role: "user",
	};

	it("should create a valid access token", () => {
		const token = createAccessToken(user);

		expect(typeof token).toBe("string");

		const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET);

		expect(payload.id).toBe(user.id);
		expect(payload.email).toBe(user.email);
		expect(payload.role).toBe(user.role);
	});

	it("should set token expiration to 15 minutes", () => {
		const token = createAccessToken(user);

		const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET);

		expect(payload.exp - payload.iat).toBe(15 * 60);
	});
});

describe("createRefreshToken", () => {
	const user = {
		id: "550e8400-e29b-41d4-a716-446655440000",
		email: "test@gmail.com",
		role: "user",
	};

	it("should create a valid refresh token", () => {
		const token = createRefreshToken(user);

		expect(typeof token).toBe("string");

		const payload = jwt.verify(token, process.env.JWT_REFRESH_SECRET);

		expect(payload.id).toBe(user.id);
	});

	it("should set token expiration to 7 days", () => {
		const token = createRefreshToken(user);

		const payload = jwt.verify(token, process.env.JWT_REFRESH_SECRET);

		expect(payload.exp - payload.iat).toBe(7 * 24 * 60 * 60);
	});
});

describe("hashToken", () => {
	it("should return a hash as a string", () => {
		const result = hashToken("test-refresh-token");

		expect(typeof result).toBe("string");
		expect(result).toMatch(/^[a-f0-9]{64}$/);
	});

	it("should return the same hash for the same token", () => {
		const firstHash = hashToken("test-refresh-token");
		const secondHash = hashToken("test-refresh-token");

		expect(firstHash).toBe(secondHash);
	});

	it("should return different hashes for different tokens", () => {
		const firstHash = hashToken("token-one");
		const secondHash = hashToken("token-two");

		expect(firstHash).not.toBe(secondHash);
	});
});
