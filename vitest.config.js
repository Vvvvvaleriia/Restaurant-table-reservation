import path from "node:path";
import { parseEnv } from "node:util";
import { readFileSync, existsSync } from "node:fs";
import { defineConfig } from "vitest/config";
import dotenv from "dotenv";

dotenv.config();

const envFile = path.join(import.meta.dirname, ".env.test");

if (!existsSync(envFile)) {
	throw new Error("Create .env.test from .env.test.example");
}

const envContent = readFileSync(envFile, "utf-8");

Object.assign(process.env, parseEnv(envContent));

export default defineConfig({
	test: {
		include: ["tests/**/*.test.js"],
		fileParallelism: false,
		testTimeout: 15000,
		hookTimeout: 60000,
		globalSetup: ["./tests/setup/globalSetup.js"],
		setupFiles: ["./tests/setup/setupFile.js"],
	},
});
