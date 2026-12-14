import { createHash, randomBytes } from 'node:crypto';
import type { Cookies } from '@sveltejs/kit';
import { db } from './db.ts';
import { settings } from './settings.ts';

// The owner's sign-ins to admin. A browser that signs in gets a random token in a cookie, and the
// database keeps only the token's hash, so a leaked database doesn't leak working sign-ins.

// A sign-in lasts this long from the last visit to admin, as in Meals.
const LIFETIME = '30 days';

/**
 * Why a sign-in didn't finish. The callback sends the browser back to the login page with one, as
 * /admin/login?error=cancelled, and the page says what happened.
 */
export type SignInError = 'cancelled' | 'failed' | 'wrong-account';

/**
 * The name of one of the sign-in's cookies. Over https it starts with __Host-: browsers keep a
 * cookie so named only when it's Secure, with Path=/ and no Domain, so another
 * dev.boyersoftware.com app can't plant one for this site. Over http, as in the tests, it keeps the
 * plain name.
 */
export function cookieName(
	url: URL,
	name: 'admin_session' | 'google_state' | 'google_verifier'
): string {
	return url.protocol === 'https:' ? `__Host-${name}` : name;
}

/**
 * Starts a sign-in for a Google account, and returns its token, for the browser's cookie, and when
 * it expires. Also deletes sign-ins that have expired, so the table keeps only live ones.
 */
export async function startSession(email: string): Promise<{ token: string; expires: Date }> {
	const sql = db();
	const token = randomBytes(32).toString('base64url');
	await sql`delete from admin_sessions where expires_at <= now()`;
	const [session] = await sql<[{ expires_at: Date }]>`
		insert into admin_sessions (token_hash, email, expires_at)
		values (${hash(token)}, ${email}, now() + ${LIFETIME}::interval)
		returning expires_at
	`;
	return { token, expires: session.expires_at };
}

/** Sets the browser's sign-in cookie, to expire with its sign-in */
export function setSessionCookie(cookies: Cookies, url: URL, token: string, expires: Date): void {
	cookies.set(cookieName(url, 'admin_session'), token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		expires
	});
}

/**
 * Whether the browser is signed in to admin: its cookie's sign-in hasn't expired, and is the
 * owner's, so changing ADMIN_EMAIL ends any other account's sign-ins. Each check extends the
 * sign-in, and its cookie, to 30 days from now. A cookie whose sign-in has ended is left to expire.
 */
export async function signedIn(cookies: Cookies, url: URL): Promise<boolean> {
	const token = cookies.get(cookieName(url, 'admin_session'));
	if (!token) return false;
	const [session] = await db()<{ expires_at: Date }[]>`
		update admin_sessions set expires_at = now() + ${LIFETIME}::interval
		where token_hash = ${hash(token)} and email = ${settings().adminEmail} and expires_at > now()
		returning expires_at
	`;
	if (!session) return false;
	setSessionCookie(cookies, url, token, session.expires_at);
	return true;
}

/** Ends every sign-in to admin, in every browser */
export async function endAllSessions(): Promise<void> {
	await db()`delete from admin_sessions`;
}

function hash(token: string): Buffer {
	return createHash('sha256').update(token).digest();
}
