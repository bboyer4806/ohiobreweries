import { createHash } from 'node:crypto';
import type { BrowserContext } from '@playwright/test';
import { isRedirect } from '@sveltejs/kit';
import { startSession } from '#lib/server/admin-sign-in.ts';
import { settings } from '#lib/server/settings.ts';
import { GET as googleCallback } from '../../src/routes/admin/login/google/callback/+server.ts';
import { expect, test } from './fixtures.ts';

// Signing out ends every sign-in to admin, so these tests share a lock that keeps them from running
// at the same time, and each deletes the sign-ins it leaves. They can't sign in to Google, so they
// write sign-ins straight into the database, and run Google's way back to the site with a
// stand-in for Google.
test.describe.configure({ lock: 'admin_sessions' });
test.afterEach(async ({ sql }) => {
	await sql`delete from admin_sessions`;
});

// The tests' server answers over http, so the sign-in's cookies have their plain names.
const SESSION_COOKIE = 'admin_session';

/** Signs a browser in, as the callback does, with a sign-in written straight into the database */
async function signIn(context: BrowserContext, email = settings().adminEmail) {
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

test('signed out, every admin page goes to the login page', async ({ page }) => {
	// /%61dmin is /admin with a letter encoded, which SvelteKit decodes to the admin page.
	for (const path of ['/admin', '/%61dmin']) {
		await page.goto(path);
		await expect(page).toHaveURL('/admin/login');
	}
	await expect(page).toHaveTitle('Sign in | Ohio Breweries');
	await expect(page.getByRole('heading', { level: 1, name: 'Sign in to admin' })).toBeVisible();
	await expect(page.getByRole('link', { name: 'Sign in with Google' })).toBeVisible();
	await expect(page.getByRole('alert')).toHaveCount(0);

	// Signing out needs a sign-in too.
	const signOut = await page.request.post('/admin/logout', {
		headers: { origin: new URL(page.url()).origin },
		maxRedirects: 0
	});
	expect(signOut.status()).toBe(303);
	expect(signOut.headers().location).toBe('/admin/login');
});

test('Sign in with Google sends the browser to Google to sign in to this site', async ({
	page
}) => {
	// Notes where the site sends the browser, and stops it there rather than going on to Google.
	let google: string | undefined;
	await page.route('**/admin/login/google', async (route) => {
		const response = await route.fetch({ maxRedirects: 0 });
		google = response.headers().location;
		await route.fulfill({ body: 'Google' });
	});
	await page.goto('/admin/login');
	const origin = new URL(page.url()).origin;
	await page.getByRole('link', { name: 'Sign in with Google' }).click();
	await expect(page.getByText('Google', { exact: true })).toBeVisible();

	const url = new URL(google ?? '');
	const cookies = Object.fromEntries(
		(await page.context().cookies()).map((cookie) => [cookie.name, cookie.value])
	);
	expect(`${url.origin}${url.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth');
	expect(Object.fromEntries(url.searchParams)).toEqual({
		response_type: 'code',
		client_id: settings().googleClientId,
		redirect_uri: `${origin}/admin/login/google/callback`,
		scope: 'openid email',
		// Google sends the state back, and the callback checks it against this browser's cookie.
		state: cookies.google_state,
		code_challenge: createHash('sha256')
			.update(cookies.google_verifier ?? '')
			.digest('base64url'),
		code_challenge_method: 'S256',
		prompt: 'select_account'
	});
});

test("a sign-in that didn't finish goes back to the login page to say so", async ({ page }) => {
	// Cancel at Google sends no code.
	await page.goto('/admin/login/google/callback?error=access_denied');
	await expect(page).toHaveURL('/admin/login?error=cancelled');
	await expect(page.getByRole('alert')).toHaveText(
		'Sign-in was cancelled or took too long. Please try again.'
	);

	// So does a code for a sign-in this browser didn't start, with no state or another one.
	await page.goto('/admin/login/google/callback?code=code&state=state');
	await expect(page).toHaveURL('/admin/login?error=cancelled');
	await page.request.get('/admin/login/google', { maxRedirects: 0 });
	await page.goto('/admin/login/google/callback?code=code&state=another-state');
	await expect(page).toHaveURL('/admin/login?error=cancelled');
});

/** Google's token endpoint's answer: an ID token for the owner's account, but for `claims` */
function idToken(claims: Record<string, unknown> = {}): Response {
	const payload = {
		iss: 'https://accounts.google.com',
		aud: settings().googleClientId,
		exp: Math.floor(Date.now() / 1000) + 60 * 60,
		sub: '1234567890',
		email: settings().adminEmail,
		email_verified: true,
		...claims
	};
	const token = ['e30', Buffer.from(JSON.stringify(payload)).toString('base64url'), 'signature'];
	return Response.json({ id_token: token.join('.') });
}

/**
 * Runs Google's way back to the site, the callback, as for a browser that started a sign-in, with
 * the test standing in for Google's token endpoint. Returns where the callback sent the browser,
 * the cookies it left, what it asked Google, and the errors it logged.
 */
async function googleCallbackWith(answer: Response) {
	const jar = new Map([
		['google_state', 'state'],
		['google_verifier', 'verifier']
	]);
	const cookies = {
		get: (name: string) => jar.get(name),
		set: (name: string, value: string) => void jar.set(name, value),
		delete: (name: string) => void jar.delete(name)
	};
	const url = new URL('http://localhost:4173/admin/login/google/callback?code=code&state=state');
	let asked: URLSearchParams | undefined;
	const logged: string[] = [];
	const { fetch } = globalThis;
	const { error } = console;
	globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
		asked = new URLSearchParams(String(init?.body));
		return answer;
	};
	console.error = (...parts: unknown[]) => {
		logged.push(parts.map((part) => (part instanceof Error ? part.message : part)).join(': '));
	};
	try {
		await googleCallback({ cookies, url } as unknown as Parameters<typeof googleCallback>[0]);
	} catch (thrown) {
		if (!isRedirect(thrown)) throw thrown;
		return { location: thrown.location, cookies: jar, asked, logged };
	} finally {
		globalThis.fetch = fetch;
		console.error = error;
	}
	throw new Error('The callback should send the browser on');
}

test("another Google account gets an error, and the owner's opens the admin area", async ({
	page,
	sql
}) => {
	const { adminEmail, googleClientId, googleClientSecret } = settings();
	// Another account, or the owner's address before Google has verified it, gets no sign-in.
	for (const claims of [{ email: 'someone@example.com' }, { email_verified: false }]) {
		const other = await googleCallbackWith(idToken(claims));
		expect(other.location).toBe('/admin/login?error=wrong-account');
		expect([...other.cookies.keys()]).toEqual([]);
	}
	expect(await sql`select email from admin_sessions`).toEqual([]);
	await page.goto('/admin/login?error=wrong-account');
	await expect(page.getByRole('alert')).toHaveText(
		"That Google account can't sign in. Only the site owner's account can."
	);

	// Google can give the owner's address with capitals.
	const owner = await googleCallbackWith(idToken({ email: adminEmail.toUpperCase() }));
	expect(owner.location).toBe('/admin');
	expect(Object.fromEntries(owner.asked ?? [])).toEqual({
		grant_type: 'authorization_code',
		code: 'code',
		code_verifier: 'verifier',
		redirect_uri: 'http://localhost:4173/admin/login/google/callback',
		client_id: googleClientId,
		client_secret: googleClientSecret
	});
	// The sign-in's cookies are used up, and the browser has its sign-in.
	expect([...owner.cookies.keys()]).toEqual([SESSION_COOKIE]);
	await page.context().addCookies([
		{
			name: SESSION_COOKIE,
			value: owner.cookies.get(SESSION_COOKIE) ?? '',
			domain: 'localhost',
			path: '/'
		}
	]);
	await page.goto('/admin');
	await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible();
	expect(await sql`select email from admin_sessions`).toEqual([{ email: adminEmail }]);
});

test("a sign-in fails if Google won't give the account, or gives one for another site", async ({
	page
}) => {
	// Each of Google's answers, and why the app logs that the sign-in failed.
	const failures: [Response, string][] = [
		[
			Response.json({ error: 'invalid_grant' }, { status: 400 }),
			`Google's token endpoint answered 400: {"error":"invalid_grant"}`
		],
		[idToken({ aud: 'another-client-id' }), 'The ID token is for another client'],
		[idToken({ iss: 'https://accounts.example.com' }), 'The ID token is from another issuer'],
		[idToken({ exp: Math.floor(Date.now() / 1000) - 60 }), 'The ID token has expired']
	];
	for (const [answer, why] of failures) {
		const failed = await googleCallbackWith(answer);
		expect(failed.location).toBe('/admin/login?error=failed');
		expect([...failed.cookies.keys()]).toEqual([]);
		expect(failed.logged).toEqual([`Google sign-in failed: ${why}`]);
	}
	await page.goto('/admin/login?error=failed');
	await expect(page.getByRole('alert')).toHaveText("Google sign-in didn't work. Please try again.");
});

test('signing out returns to the public site and locks admin again, in every browser', async ({
	browser,
	page
}) => {
	await signIn(page.context());
	const elsewhere = await browser.newContext();
	await signIn(elsewhere);

	await page.goto('/admin');
	await expect(page).toHaveTitle('Admin | Ohio Breweries');
	await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible();
	// Signed in, the login page goes on to admin.
	await page.goto('/admin/login');
	await expect(page).toHaveURL('/admin');

	await page.getByRole('button', { name: 'Sign out' }).click();
	await expect(page).toHaveURL('/');
	await expect(page.getByRole('heading', { level: 1, name: 'Ohio Breweries' })).toBeVisible();

	// Admin is locked again, from Back too, and in the other browser.
	await page.goBack();
	await expect(page).toHaveURL('/admin/login');
	const other = await elsewhere.newPage();
	await other.goto('/admin');
	await expect(other).toHaveURL('/admin/login');
	await elsewhere.close();
});

test("a sign-in lasts 30 days from the last visit, and only while it's the owner's", async ({
	page,
	sql
}) => {
	await signIn(page.context());
	// A visit to admin takes a sign-in about to expire to 30 days from now, its cookie too.
	await sql`update admin_sessions set expires_at = now() + interval '1 minute'`;
	await page.goto('/admin');
	await expect(page.getByRole('heading', { level: 1, name: 'Admin' })).toBeVisible();
	const days = (seconds: number) => Math.round((seconds * 1000 - Date.now()) / 86_400_000);
	const [session] = await sql<[{ expires: number }]>`
		select extract(epoch from expires_at)::float8 as expires from admin_sessions
	`;
	expect(days(session.expires)).toBe(30);
	const cookie = (await page.context().cookies()).find(({ name }) => name === SESSION_COOKIE);
	expect(days(cookie?.expires ?? 0)).toBe(30);

	// Once it expires, admin is locked.
	await sql`update admin_sessions set expires_at = now()`;
	await page.goto('/admin');
	await expect(page).toHaveURL('/admin/login');

	// So is a sign-in by an account that's no longer ADMIN_EMAIL's.
	await signIn(page.context(), 'former-owner@example.com');
	await page.goto('/admin');
	await expect(page).toHaveURL('/admin/login');
});
