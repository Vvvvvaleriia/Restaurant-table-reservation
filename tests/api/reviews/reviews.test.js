import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../../src/app.js";
import { User } from "../../../src/models/user.js";
import { TableType } from "../../../src/models/tableType.js";
import { Table } from "../../../src/models/table.js";
import { Reservation } from "../../../src/models/reservation.js";
import { Review } from "../../../src/models/review.js";
import { createAccessToken } from "../../../src/utils/token.js";

const NON_EXISTENT_ID = "00000000-0000-4000-8000-000000000000";
const RATING_MESSAGE = "Rating must be an integer between 1 and 5";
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

async function createReservation(user, overrides = {}) {
	counter += 1;

	const tableType = await TableType.create({
		name: `Type ${counter}`,
		markup: 10,
	});

	const table = await Table.create({
		tableNumber: counter,
		seats: 4,
		tableTypeId: tableType.id,
	});

	return await Reservation.create({
		userId: user.id,
		tableId: table.id,
		guests: 2,
		reservationDatetime: new Date(Date.now() - 24 * 60 * 60 * 1000),
		status: "completed",
		...overrides,
	});
}

async function createReview(user, overrides = {}) {
	const reservation = await createReservation(user);
	return await Review.create({
		userId: user.id,
		reservationId: reservation.id,
		rating: 4,
		comment: "Nice",
		...overrides,
	});
}

function auth(user) {
	return { Authorization: `Bearer ${createAccessToken(user)}` };
}

describe("POST /reviews", () => {
	it("201: owner creates a review for a completed reservation", async () => {
		const user = await createUser();
		const reservation = await createReservation(user);

		const resp = await request(app).post("/reviews").set(auth(user)).send({
			reservationId: reservation.id,
			rating: 5,
			comment: "  Great  ",
		});

		expect(resp.status).toBe(201);
		expect(resp.body).toMatchObject({
			userId: user.id,
			reservationId: reservation.id,
			rating: 5,
			comment: "Great",
		});

		const saved = await Review.findByPk(resp.body.id);
		expect(saved.rating).toBe(5);
		expect(saved.comment).toBe("Great");
	});

	it("201: comment is optional", async () => {
		const user = await createUser();
		const reservation = await createReservation(user);

		const resp = await request(app)
			.post("/reviews")
			.set(auth(user))
			.send({ reservationId: reservation.id, rating: 3 });

		expect(resp.status).toBe(201);
		expect(resp.body.comment).toBeNull();
	});

	it("400: empty body", async () => {
		const user = await createUser();

		const resp = await request(app)
			.post("/reviews")
			.set(auth(user))
			.send({});

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid or empty request body");
	});

	it("400: required field is missing", async () => {
		const user = await createUser();

		const resp = await request(app)
			.post("/reviews")
			.set(auth(user))
			.send({ rating: 5 });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(
			"reservation ID and rating are required",
		);
	});

	it.each([
		["rating is 0", { rating: 0 }, RATING_MESSAGE],
		["rating is 6", { rating: 6 }, RATING_MESSAGE],
		["rating is a string", { rating: "5" }, RATING_MESSAGE],
		[
			"reservationId is not a uuid",
			{ reservationId: "abc" },
			"Invalid reservation ID",
		],
		["comment is blank", { comment: "   " }, "Comment must be a string"],
		["comment is a number", { comment: 123 }, "Comment must be a string"],
	])("400: %s", async (_label, override, message) => {
		const user = await createUser();
		const reservation = await createReservation(user);

		const resp = await request(app)
			.post("/reviews")
			.set(auth(user))
			.send({ reservationId: reservation.id, rating: 5, ...override });

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(message);
		expect(await Review.count()).toBe(0);
	});

	it.each([["active"], ["cancelled"]])(
		"400: reservation with status %s cannot be reviewed",
		async (status) => {
			const user = await createUser();
			const reservation = await createReservation(user, { status });

			const resp = await request(app)
				.post("/reviews")
				.set(auth(user))
				.send({ reservationId: reservation.id, rating: 5 });

			expect(resp.status).toBe(400);
			expect(resp.body.message).toBe(
				"Review can only be created for completed reservations",
			);
			expect(await Review.count()).toBe(0);
		},
	);

	it("401: no token", async () => {
		const resp = await request(app).post("/reviews").send({});

		expect(resp.status).toBe(401);
	});

	it("403: cannot review someone else's reservation", async () => {
		const owner = await createUser();
		const other = await createUser();
		const reservation = await createReservation(owner);

		const resp = await request(app)
			.post("/reviews")
			.set(auth(other))
			.send({ reservationId: reservation.id, rating: 5 });

		expect(resp.status).toBe(403);
		expect(resp.body.message).toBe("This is not your reservation");
		expect(await Review.count()).toBe(0);
	});

	it("404: reservation does not exist or is soft-deleted", async () => {
		const user = await createUser();
		const deleted = await createReservation(user);
		await deleted.destroy();

		const missing = await request(app)
			.post("/reviews")
			.set(auth(user))
			.send({ reservationId: NON_EXISTENT_ID, rating: 5 });
		const softDeleted = await request(app)
			.post("/reviews")
			.set(auth(user))
			.send({ reservationId: deleted.id, rating: 5 });

		expect(missing.status).toBe(404);
		expect(missing.body.message).toBe("Reservation not found");
		expect(softDeleted.status).toBe(404);
	});

	it("409: review for this reservation already exists", async () => {
		const user = await createUser();
		const review = await createReview(user);

		const resp = await request(app)
			.post("/reviews")
			.set(auth(user))
			.send({ reservationId: review.reservationId, rating: 5 });

		expect(resp.status).toBe(409);
		expect(resp.body.message).toBe(
			"Review for this reservation already exists",
		);
		expect(await Review.count()).toBe(1);
	});
});

describe("GET /reviews", () => {
	it("200: public list with pagination and only the author's name", async () => {
		const user = await createUser({ name: "Olena" });
		await createReview(user);
		await createReview(user);
		await createReview(user);

		const resp = await request(app).get("/reviews?limit=2&page=2");

		expect(resp.status).toBe(200);
		expect(resp.body.data).toHaveLength(1);
		expect(resp.body.data[0].user).toEqual({ name: "Olena" });
		expect(resp.body.pagination).toEqual({
			totalItems: 3,
			totalPages: 2,
			currentPage: 2,
			limit: 2,
		});
	});

	it.each([["limit=0"], ["limit=101"], ["page=0"], ["page=abc"]])(
		"400: invalid pagination (%s)",
		async (query) => {
			const resp = await request(app).get(`/reviews?${query}`);

			expect(resp.status).toBe(400);
		},
	);
});

describe("GET /reviews/:id", () => {
	it("200: returns the review with the author's name", async () => {
		const user = await createUser({ name: "Olena" });
		const review = await createReview(user, { rating: 5, comment: "Top" });

		const resp = await request(app).get(`/reviews/${review.id}`);

		expect(resp.status).toBe(200);
		expect(resp.body).toMatchObject({
			id: review.id,
			rating: 5,
			comment: "Top",
		});
		expect(resp.body.user).toEqual({ name: "Olena" });
	});

	it("400: invalid uuid", async () => {
		const resp = await request(app).get("/reviews/not-a-uuid");

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe("Invalid UUID");
	});

	it("404: review does not exist", async () => {
		const resp = await request(app).get(`/reviews/${NON_EXISTENT_ID}`);

		expect(resp.status).toBe(404);
		expect(resp.body.message).toBe("Review not found");
	});
});

describe("PUT /reviews/:id", () => {
	it("200: owner updates rating and comment", async () => {
		const user = await createUser();
		const review = await createReview(user);

		const resp = await request(app)
			.put(`/reviews/${review.id}`)
			.set(auth(user))
			.send({ rating: 2, comment: "  Worse  " });

		expect(resp.status).toBe(200);
		expect(resp.body).toMatchObject({ rating: 2, comment: "Worse" });

		const saved = await Review.findByPk(review.id);
		expect(saved.rating).toBe(2);
		expect(saved.comment).toBe("Worse");
	});

	it("200: partial update changes only the given field", async () => {
		const user = await createUser();
		const review = await createReview(user, { comment: "Nice" });

		const resp = await request(app)
			.put(`/reviews/${review.id}`)
			.set(auth(user))
			.send({ rating: 1 });

		expect(resp.status).toBe(200);

		const saved = await Review.findByPk(review.id);
		expect(saved.rating).toBe(1);
		expect(saved.comment).toBe("Nice");
	});

	it("200: comment can be cleared with null", async () => {
		const user = await createUser();
		const review = await createReview(user);

		const resp = await request(app)
			.put(`/reviews/${review.id}`)
			.set(auth(user))
			.send({ comment: null });

		expect(resp.status).toBe(200);
		expect((await Review.findByPk(review.id)).comment).toBeNull();
	});

	it("200: admin updates someone else's review", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();
		const review = await createReview(user);

		const resp = await request(app)
			.put(`/reviews/${review.id}`)
			.set(auth(admin))
			.send({ comment: "Edited by admin" });

		expect(resp.status).toBe(200);
		expect((await Review.findByPk(review.id)).comment).toBe(
			"Edited by admin",
		);
	});

	it("400: empty body or extra field", async () => {
		const user = await createUser();
		const review = await createReview(user);
		const other = await createReservation(user);

		const empty = await request(app)
			.put(`/reviews/${review.id}`)
			.set(auth(user))
			.send({});
		const extra = await request(app)
			.put(`/reviews/${review.id}`)
			.set(auth(user))
			.send({ reservationId: other.id });

		expect(empty.status).toBe(400);
		expect(empty.body.message).toBe("Invalid or empty request body");
		expect(extra.status).toBe(400);

		const saved = await Review.findByPk(review.id);
		expect(saved.reservationId).toBe(review.reservationId);
	});

	it.each([
		["rating is 0", { rating: 0 }, RATING_MESSAGE],
		["rating is 6", { rating: 6 }, RATING_MESSAGE],
		["rating is a string", { rating: "5" }, RATING_MESSAGE],
		["comment is blank", { comment: "   " }, "Comment must be a string"],
		["comment is a number", { comment: 123 }, "Comment must be a string"],
	])("400: %s, data is not changed", async (_label, body, message) => {
		const user = await createUser();
		const review = await createReview(user, { rating: 4, comment: "Nice" });

		const resp = await request(app)
			.put(`/reviews/${review.id}`)
			.set(auth(user))
			.send(body);

		expect(resp.status).toBe(400);
		expect(resp.body.message).toBe(message);

		const saved = await Review.findByPk(review.id);
		expect(saved.rating).toBe(4);
		expect(saved.comment).toBe("Nice");
	});

	it("401: no token", async () => {
		const resp = await request(app)
			.put(`/reviews/${NON_EXISTENT_ID}`)
			.send({ rating: 5 });

		expect(resp.status).toBe(401);
	});

	it("403: user cannot update someone else's review", async () => {
		const owner = await createUser();
		const other = await createUser();
		const review = await createReview(owner, { rating: 4 });

		const resp = await request(app)
			.put(`/reviews/${review.id}`)
			.set(auth(other))
			.send({ rating: 1 });

		expect(resp.status).toBe(403);
		expect(resp.body.message).toBe("Access denied");
		expect((await Review.findByPk(review.id)).rating).toBe(4);
	});

	it("404: review does not exist", async () => {
		const user = await createUser();

		const resp = await request(app)
			.put(`/reviews/${NON_EXISTENT_ID}`)
			.set(auth(user))
			.send({ rating: 5 });

		expect(resp.status).toBe(404);
		expect(resp.body.message).toBe("Review not found");
	});
});

describe("DELETE /reviews/:id", () => {
	it("200: owner deletes own review", async () => {
		const user = await createUser();
		const review = await createReview(user);

		const resp = await request(app)
			.delete(`/reviews/${review.id}`)
			.set(auth(user));

		expect(resp.status).toBe(200);
		expect(await Review.findByPk(review.id)).toBeNull();
	});

	it("200: admin deletes someone else's review", async () => {
		const admin = await createUser({ role: "admin" });
		const user = await createUser();
		const review = await createReview(user);

		const resp = await request(app)
			.delete(`/reviews/${review.id}`)
			.set(auth(admin));

		expect(resp.status).toBe(200);
		expect(await Review.findByPk(review.id)).toBeNull();
	});

	it("200: after deleting, a new review for the same reservation is allowed", async () => {
		const user = await createUser();
		const review = await createReview(user);

		await request(app).delete(`/reviews/${review.id}`).set(auth(user));
		const resp = await request(app)
			.post("/reviews")
			.set(auth(user))
			.send({ reservationId: review.reservationId, rating: 5 });

		expect(resp.status).toBe(201);
	});

	it("401: no token", async () => {
		const resp = await request(app).delete(`/reviews/${NON_EXISTENT_ID}`);

		expect(resp.status).toBe(401);
	});

	it("403: user cannot delete someone else's review", async () => {
		const owner = await createUser();
		const other = await createUser();
		const review = await createReview(owner);

		const resp = await request(app)
			.delete(`/reviews/${review.id}`)
			.set(auth(other));

		expect(resp.status).toBe(403);
		expect(await Review.findByPk(review.id)).not.toBeNull();
	});

	it("404: review does not exist or was already deleted", async () => {
		const user = await createUser();
		const review = await createReview(user);

		const missing = await request(app)
			.delete(`/reviews/${NON_EXISTENT_ID}`)
			.set(auth(user));
		await request(app).delete(`/reviews/${review.id}`).set(auth(user));
		const again = await request(app)
			.delete(`/reviews/${review.id}`)
			.set(auth(user));

		expect(missing.status).toBe(404);
		expect(again.status).toBe(404);
	});
});

describe("Review and reservation relation", () => {
	it("review is deleted together with its reservation", async () => {
		const user = await createUser();
		const review = await createReview(user);

		await Reservation.destroy({
			where: { id: review.reservationId },
			force: true,
		});

		expect(await Review.findByPk(review.id)).toBeNull();
	});
});
