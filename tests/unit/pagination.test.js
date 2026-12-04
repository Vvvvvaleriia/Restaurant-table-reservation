import { describe, it, expect } from "vitest";
import {
	parsePagination,
	paginatedResponse,
} from "../../src/utils/pagination.js";

describe("parsePagination", () => {
	it("should calculate offset for the first page", () => {
		const result = parsePagination(10, 1);

		expect(result).toEqual({ offset: 0 });
	});

	it("should calculate offset for the next page", () => {
		const result = parsePagination(10, 3);

		expect(result).toEqual({ offset: 20 });
	});

	it("should accept the minimum limit", () => {
		const result = parsePagination(1, 1);

		expect(result).toEqual({ offset: 0 });
	});

	it("should accept the maximum limit", () => {
		const result = parsePagination(100, 2);

		expect(result).toEqual({ offset: 100 });
	});

	it("should throw error if limit is less than 1", () => {
		expect(() => parsePagination(0, 1)).toThrow(
			"Limit must be 1-100 and page must be a positive integer",
		);
	});

	it("should throw error if limit is greater than 100", () => {
		expect(() => parsePagination(101, 1)).toThrow(
			"Limit must be 1-100 and page must be a positive integer",
		);
	});

	it("should throw error if page is less than 1", () => {
		expect(() => parsePagination(10, 0)).toThrow(
			"Limit must be 1-100 and page must be a positive integer",
		);
	});

	it("should throw error for non-integer values", () => {
		expect(() => parsePagination(10.5, 1)).toThrow();
		expect(() => parsePagination(10, 1.5)).toThrow();
	});

	it("should throw error for non-number values", () => {
		expect(() => parsePagination("10", 1)).toThrow();
		expect(() => parsePagination(10, "1")).toThrow();
	});
});

describe("paginationResponse", () => {
	it("should return paginated response", () => {
		const rows = [
			{ id: 1, name: "John" },
			{ id: 2, name: "Alice" },
		];

		const result = paginatedResponse(20, rows, 10, 1);

		expect(result).toEqual({
			data: rows,
			pagination: {
				totalItems: 20,
				totalPages: 2,
				currentPage: 1,
				limit: 10,
			},
		});
	});

	it("should calculate total pages with rounding up", () => {
		const result = paginatedResponse(25, [], 10, 1);

		expect(result.pagination.totalPages).toBe(3);
	});

	it("should return zero total pages when there are no items", () => {
		const result = paginatedResponse(0, [], 10, 1);

		expect(result.pagination.totalPages).toBe(0);
	});

	it("should return an empty data array when there are no rows", () => {
		const result = paginatedResponse(0, [], 10, 1);

		expect(result.data).toEqual([]);
	});
});
