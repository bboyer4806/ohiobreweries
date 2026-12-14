import { test as base, type BrowserContext } from '@playwright/test';
import type postgres from 'postgres';
import { startSession } from '#lib/server/admin-sign-in.ts';
import { db } from '#lib/server/db.ts';
import { migrate } from '#lib/server/schema.ts';
import { settings } from '#lib/server/settings.ts';

export { expect } from '@playwright/test';

// The tests' server answers over http, so the sign-in's cookies have their plain names.
export const SESSION_COOKIE = 'admin_session';

/**
 * Signs a browser in to admin, as Google's way back to the site does, with a sign-in written
 * straight into the database. Signing out ends every sign-in, so tests that sign in share the
 * admin_sessions lock.
 */
export async function signIn(context: BrowserContext, email = settings().adminEmail) {
	const { token, expires } = await startSession(email);
	await context.addCookies([
		{
			name: SESSION_COOKIE,
			value: token,
			domain: 'localhost',
			path: '/',
			expires: expires.getTime() / 1000
		}
	]);
}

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
