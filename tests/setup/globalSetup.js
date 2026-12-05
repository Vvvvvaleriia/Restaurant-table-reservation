import pg from "pg";
import { execFileSync } from "node:child_process";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "../..");

async function createDbIfMiss(databaseUrl) {
	const url = new URL(databaseUrl);
	const dbName = url.pathname.slice(1);

	url.pathname = "/postgres";
	const client = new pg.Client({ connectionString: url.toString() });

	try {
		await client.connect();
		console.log("connected");
	} catch (error) {
		throw new Error("Failed to connect to the Postgres server", {
			cause: error,
		});
	}
	try {
		const { rowCount } = await client.query(
			"SELECT * FROM pg_database WHERE datname = $1",
			[dbName],
		);
		if (rowCount === 0) {
			await client.query(
				`CREATE DATABASE ${client.escapeIdentifier(dbName)}`,
			);
			console.log(dbName, "test db created");
		}
	} finally {
		await client.end();
	}
}

function runMigrations(databaseUrl) {
	try {
		execFileSync("cmd.exe", ["/c", "npm.cmd", "run", "db:migrate"], {
			cwd: ROOT,
			env: { ...process.env, DATABASE_URL: databaseUrl },
			stdio: "inherit",
		});
	} catch (error) {
		throw new Error("Migrations were not applied");
	}
}

export default async function globalSetup() {
	const databaseUrl = process.env.DATABASE_URL;

	if (!databaseUrl || !databaseUrl.includes("for_testing")) {
		throw new Error(
			"DATABASE_URL in .env.test must contain 'for_testing'",
			{
				cause: error,
			},
		);
	}
	await createDbIfMiss(databaseUrl);
	runMigrations(databaseUrl);
}
