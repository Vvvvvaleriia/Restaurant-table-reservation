import { beforeEach, afterAll } from "vitest";
import { truncateAllTables } from "../helpers/db";
import { sequelize } from "../../src/db";

beforeEach(async () => {
	console.log("crear tables");
	await truncateAllTables();
});

afterAll(async () => {
	await sequelize.close();
});
