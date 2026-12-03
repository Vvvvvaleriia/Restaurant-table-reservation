import { sequelize } from "../../src/db.js";

export async function truncateAllTables() {
	await sequelize.query(
		"TRUNCATE TABLE review, reservations, tableTypes, tables, users RESTART IDENTITY CASCADE",
	);
}
