import { defineConfig } from '@playwright/test';

const port = 4173;

// The app won't start without a database (src/lib/server/db.ts). CI gives the tests a Postgres
// service container; elsewhere, point DATABASE_URL at your own (AGENTS.md, "Development").
if (!process.env.DATABASE_URL) {
	throw new Error('Set DATABASE_URL to a Postgres database for the tests to use');
}

// The admin sign-in's settings (src/lib/server/settings.ts), for the test server and for the tests
// that call its sign-in code. The tests never reach Google: they stand in for it.
Object.assign(process.env, {
	GOOGLE_CLIENT_ID: 'e2e-client-id',
	GOOGLE_CLIENT_SECRET: 'e2e-client-secret',
	ADMIN_EMAIL: 'owner@example.com'
});

// Runs the tests against the production build.
export default defineConfig({
	testDir: 'tests/e2e',
	testMatch: '**/*.e2e.ts',
	fullyParallel: true,
	// CLAUDECODE is set in Claude Code's shell; dot keeps passing tests out of its context.
	reporter: process.env.CI ? 'github' : process.env.CLAUDECODE ? 'dot' : 'list',
	use: {
		baseURL: `http://localhost:${port}`,
		trace: 'retain-on-failure',
		// Lets a machine with a different preinstalled Chromium run the tests.
		launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH }
	},
	webServer: {
		command: `npm run build && npx vite preview --port ${port} --strictPort`,
		// The home page rather than /healthz, which needs the database: if the database is down, the
		// /healthz test fails and says so, instead of the server never counting as started.
		url: `http://localhost:${port}/`,
		reuseExistingServer: false,
		timeout: 180_000
	}
});
