import { describe, it, expect } from "vitest";
import {
	checkAllowedFields,
	checkNullableString,
	checkMarkup,
	checkUuid,
	checkNumber,
	checkName,
	checkEmail,
	checkPhone,
	checkPassword,
	checkRefreshToken,
	parseFutureDate,
	checkEnum,
	parseDate,
} from "../../src/utils/validation.js";

describe("checkAllowedFields", () => {
	const allowedFields = ["name", "email", "phone"];

	it("should accept allowed fields", () => {
		expect(() =>
			checkAllowedFields(allowedFields, {
				name: "John",
				email: "john@gmail.com",
			}),
		).not.toThrow();
	});

	it("should throw error for empty body", () => {
		expect(() => checkAllowedFields(allowedFields, {})).toThrow(
			"Invalid or empty request body",
		);
	});

	it("should throw error for unknown fields", () => {
		expect(() =>
			checkAllowedFields(allowedFields, {
				name: "John",
				age: 25,
			}),
		).toThrow("Invalid or empty request body");
	});
});

describe("checkNullableString", () => {
	it("should accept a valid string", () => {
		expect(() =>
			checkNullableString("John", "Invalid value"),
		).not.toThrow();
	});

	it("should accept null and undefined", () => {
		expect(() => checkNullableString(null, "Invalid value")).not.toThrow();
		expect(() =>
			checkNullableString(undefined, "Invalid value"),
		).not.toThrow();
	});

	it("should throw error for an empty string", () => {
		expect(() => checkNullableString("   ", "Invalid value")).toThrow(
			"Invalid value",
		);
	});

	it("should throw error for a non-string value", () => {
		expect(() => checkNullableString(123, "Invalid value")).toThrow(
			"Invalid value",
		);
	});
});

describe("checkMarkup", () => {
	it("should accept a non-negative number", () => {
		expect(() => checkMarkup(10)).not.toThrow();
		expect(() => checkMarkup(0)).not.toThrow();
	});

	it("should throw error for a negative number", () => {
		expect(() => checkMarkup(-5)).toThrow(
			"Markup must be a non-negative number",
		);
	});

	it("should throw error for a non-number value", () => {
		expect(() => checkMarkup("10")).toThrow(
			"Markup must be a non-negative number",
		);
	});

	it("should throw error for NaN and Infinity", () => {
		expect(() => checkMarkup(NaN)).toThrow();
		expect(() => checkMarkup(Infinity)).toThrow();
	});
});

describe("checkUuid", () => {
	it("should accept a valid UUID", () => {
		expect(() =>
			checkUuid("550e8400-e29b-41d4-a716-446655440000", "User"),
		).not.toThrow();
	});

	it("should throw error for an invalid UUID", () => {
		expect(() => checkUuid("invalid-id", "User")).toThrow(
			"Invalid User ID",
		);
	});

	it("should throw error for a non-string value", () => {
		expect(() => checkUuid(123, "User")).toThrow("Invalid User ID");
	});
});

describe("checkNumber", () => {
	it("should accept an integer within the allowed range", () => {
		expect(() =>
			checkNumber(5, "Invalid number", { min: 1, max: 10 }),
		).not.toThrow();
	});

	it("should accept the minimum and maximum values", () => {
		expect(() =>
			checkNumber(1, "Invalid number", { min: 1, max: 10 }),
		).not.toThrow();
		expect(() =>
			checkNumber(10, "Invalid number", { min: 1, max: 10 }),
		).not.toThrow();
	});

	it("should throw error for a number outside the range", () => {
		expect(() =>
			checkNumber(0, "Invalid number", { min: 1, max: 10 }),
		).toThrow("Invalid number");
		expect(() =>
			checkNumber(11, "Invalid number", { min: 1, max: 10 }),
		).toThrow("Invalid number");
	});

	it("should throw error for a non-integer value", () => {
		expect(() => checkNumber(2.5, "Invalid number")).toThrow(
			"Invalid number",
		);
	});
});

describe("checkName", () => {
	it("should return a trimmed name", () => {
		expect(checkName("  John  ")).toBe("John");
	});

	it("should throw error for an empty name", () => {
		expect(() => checkName("   ")).toThrow(
			"Name must be a non-empty string",
		);
	});

	it("should throw error for a non-string value", () => {
		expect(() => checkName(123)).toThrow("Name must be a non-empty string");
	});
});

describe("checkEmail", () => {
	it("should return a normalized email", () => {
		expect(checkEmail(" TEST@GMAIL.COM ")).toBe("test@gmail.com");
	});

	it("should throw error for an invalid email", () => {
		expect(() => checkEmail("invalid-email")).toThrow("Invalid email");
	});

	it("should throw error for a non-string value", () => {
		expect(() => checkEmail(123)).toThrow("Invalid email");
	});
});

describe("checkPhone", () => {
	it("should return a trimmed phone number", () => {
		expect(checkPhone(" +380991234567 ")).toBe("+380991234567");
	});

	it("should throw error for an invalid phone number", () => {
		expect(() => checkPhone("123")).toThrow("Invalid phone");
	});

	it("should throw error for a non-string value", () => {
		expect(() => checkPhone(123)).toThrow("Invalid phone");
	});
});

describe("checkPassword", () => {
	it("should accept a password with valid length", () => {
		expect(() => checkPassword("password123")).not.toThrow();
	});

	it("should throw error for a password shorter than 8 characters", () => {
		expect(() => checkPassword("short")).toThrow(
			"Password must be between 8 and 72 characters",
		);
	});

	it("should throw error for a password longer than 72 characters", () => {
		expect(() => checkPassword("a".repeat(73))).toThrow(
			"Password must be between 8 and 72 characters",
		);
	});

	it("should throw error for an empty password", () => {
		expect(() => checkPassword("   ")).toThrow(
			"Password must be between 8 and 72 characters",
		);
	});
});

describe("checkRefreshToken", () => {
	it("should accept a valid refresh token", () => {
		expect(() => checkRefreshToken("valid-refresh-token")).not.toThrow();
	});

	it("should throw error if token is missing", () => {
		expect(() => checkRefreshToken(undefined)).toThrow(
			"Refresh token is required",
		);
	});

	it("should throw error for an empty token", () => {
		expect(() => checkRefreshToken("")).toThrow(
			"Refresh token is required",
		);
	});

	it("should throw error for a non-string value", () => {
		expect(() => checkRefreshToken(123)).toThrow(
			"Refresh token is required",
		);
	});
});

describe("parseFutureData", () => {
	it("should return a Date object for a future date", () => {
		const futureDate = new Date(Date.now() + 86400000).toISOString();

		const result = parseFutureDate(futureDate);

		expect(result).toBeInstanceOf(Date);
		expect(result.getTime()).toBeGreaterThan(Date.now());
	});

	it("should throw error for an invalid date", () => {
		expect(() => parseFutureDate("invalid-date")).toThrow(
			"Invalid reservation date and time",
		);
	});

	it("should throw error for a date in the past", () => {
		expect(() => parseFutureDate("2020-01-01")).toThrow(
			"Reservation date and time must be in the future",
		);
	});

	it("should throw error for an empty value", () => {
		expect(() => parseFutureDate("")).toThrow(
			"Invalid reservation date and time",
		);
	});
});

describe("checkEnum", () => {
	const allowed = ["active", "cancelled", "completed"];

	it("should accept an allowed value", () => {
		expect(() =>
			checkEnum("active", allowed, "Invalid status"),
		).not.toThrow();
	});

	it("should throw error for a value outside the allowed list", () => {
		expect(() => checkEnum("pending", allowed, "Invalid status")).toThrow(
			"Invalid status",
		);
	});

	it("should throw error for a non-string value", () => {
		expect(() => checkEnum(123, allowed, "Invalid status")).toThrow(
			"Invalid status",
		);
	});
});

describe("parseDate", () => {
	it("should return a Date object for a valid date", () => {
		const result = parseDate("2026-12-01", "Start");

		expect(result).toBeInstanceOf(Date);
	});

	it("should throw error for an invalid date", () => {
		expect(() => parseDate("invalid-date", "Start")).toThrow(
			"Invalid Start date",
		);
	});

	it("should throw error for an empty value", () => {
		expect(() => parseDate("", "Start")).toThrow("Start is required");
	});

	it("should throw error for a non-string value", () => {
		expect(() => parseDate(123, "Start")).toThrow("Start is required");
	});
});
