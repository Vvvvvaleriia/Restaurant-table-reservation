import { beforeEach, afterAll } from "vitest";
import { truncateAllTables } from "../helpers/db.js";
import { sequelize } from "../../src/db.js";

beforeEach(async () => {
	await truncateAllTables();
});

afterAll(async () => {
	await sequelize.close();
});
