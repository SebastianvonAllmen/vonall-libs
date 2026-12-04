import { defineConfig } from "vitest/config";

export default defineConfig({
	test: {
		projects: [
			{
				extends: true,
				test: { name: "unit", include: ["src/**/*.test.ts"], exclude: ["src/**/*.db.test.ts"], environment: "node" },
			},
			{
				// Against a real Postgres (tooling/db/): the policies are the database's, a mock would prove nothing
				extends: true,
				test: { name: "db", include: ["src/**/*.db.test.ts"], environment: "node", globalSetup: ["../../tooling/db/globalSetup.ts"], fileParallelism: false },
			},
		],
	},
});
