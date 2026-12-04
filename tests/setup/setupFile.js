import { beforeEach, afterAll } from "vitest";
import { truncateAllTables } from "../helpers/db";
import { sequelize } from "../../src/db";

beforeEach(async () => {
	await truncateAllTables();
});

afterAll(async () => {
	await sequelize.close();
});
