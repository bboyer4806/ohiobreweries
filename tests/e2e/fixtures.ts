import { test as base } from '@playwright/test';
import type postgres from 'postgres';
import { db } from '#lib/server/db.ts';
import { migrate } from '#lib/server/schema.ts';

export { expect } from '@playwright/test';

/**
 * Playwright's test, with the database for tests that use it directly: the app code's own
 * connection (db.ts), with its schema brought up to date, rather than counting on the app having
 * done it. The test files a worker runs share it, so it's closed when the worker finishes.
 */
export const test = base.extend<{}, { sql: postgres.Sql }>({
	sql: [
		async ({}, use) => {
			const sql = db();
			await migrate(sql);
			await use(sql);
			await sql.end();
		},
		{ scope: 'worker' }
	]
});
