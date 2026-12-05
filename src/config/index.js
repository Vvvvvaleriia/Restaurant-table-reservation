try {
	process.loadEnvFile();
} catch {}

for (const key of ["DATABASE_URL", "JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET"]) {
	if (!process.env[key]) throw new Error(`Missing env variable ${key}`);
}
