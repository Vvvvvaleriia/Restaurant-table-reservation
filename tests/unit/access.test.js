import { describe, it, expect } from "vitest";
import checkOwnerOrAdmin from "../../src/utils/access.js";

describe("checkOwnerOrAdmin", () => {
	it("should allow access to the owner", () => {
		expect(() =>
			checkOwnerOrAdmin("user-1", "user-1", "user"),
		).not.toThrow();
	});

	it("should allow access to admin", () => {
		expect(() =>
			checkOwnerOrAdmin("user-1", "user-2", "admin"),
		).not.toThrow();
	});

	it("should allow access when the owner is admin", () => {
		expect(() =>
			checkOwnerOrAdmin("user-1", "user-1", "admin"),
		).not.toThrow();
	});

	it("should deny access to another user", () => {
		expect(() => checkOwnerOrAdmin("user-1", "user-2", "user")).toThrow(
			"Access denied",
		);
	});

	it("should deny access to a user with another role", () => {
		expect(() => checkOwnerOrAdmin("user-1", "user-2", "guest")).toThrow(
			"Access denied",
		);
	});
});
