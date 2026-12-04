import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "../../../src/app.js";
import {
	User,
	TableType,
	Table,
	Reservation,
	Review,
} from "../../../src/models/index.js";
import { createAccessToken } from "../../../src/utils/token.js";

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
