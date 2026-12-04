import { sequelize } from "../../src/db.js";

export async function truncateAllTables() {
	await sequelize.query(
		"TRUNCATE TABLE reviews, reservations, table_types, tables, users RESTART IDENTITY CASCADE",
	);
}
