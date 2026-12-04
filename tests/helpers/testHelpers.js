import {
	User,
	TableType,
	Table,
	Reservation,
	Review,
} from "../../src/models/index.js";

export const NON_EXISTENT_ID = "00000000-0000-4000-8000-000000000000";

export const validType = {
	name: "VIP",
	description: "Private room",
	markup: 25.5,
};

let counter = 0;

export async function createUser(overrides = {}) {
	counter += 1;

	return await User.create({
		name: "Test User",
		email: `user${counter}@example.com`,
		phone: "+380501234567",
		passwordHash: "x".repeat(60),
		...overrides,
	});
}

export async function createTableType(overrides = {}) {
	counter += 1;

	return await TableType.create({
		name: `Type ${counter}`,
		description: "Some description",
		markup: 10,
		...overrides,
	});
}

export async function createTable(tableType = null, overrides = {}) {
	counter += 1;

	if (!tableType) {
		tableType = await createTableType();
	}

	return await Table.create({
		tableNumber: counter,
		seats: 4,
		tableTypeId: tableType.id,
		...overrides,
	});
}

export async function createReservation(user, table = null, overrides = {}) {
	if (!table) {
		table = await createTable();
	}

	return await Reservation.create({
		userId: user.id,
		tableId: table.id,
		guests: 2,
		reservationDatetime: new Date(Date.now() + 24 * 60 * 60 * 1000),
		status: "active",
		...overrides,
	});
}

export async function createReview(user, overrides = {}) {
	const reservation = await createReservation(user, undefined, {
		reservationDatetime: new Date(Date.now() - 24 * 60 * 60 * 1000),
		status: "completed",
	});

	return await Review.create({
		userId: user.id,
		reservationId: reservation.id,
		rating: 4,
		comment: "Nice",
		...overrides,
	});
}

export function bookingBody(table, overrides = {}) {
	return {
		tableId: table.id,
		guests: 2,
		reservationDatetime: new Date(
			Date.now() + 48 * 60 * 60 * 1000,
		).toISOString(),
		...overrides,
	};
}

export function guestBody(table, overrides = {}) {
	return {
		userData: {
			name: "New Guest",
			email: "new.guest@example.com",
			phone: "+380671112233",
			password: "password123",
		},
		reservationData: bookingBody(table),
		...overrides,
	};
}
