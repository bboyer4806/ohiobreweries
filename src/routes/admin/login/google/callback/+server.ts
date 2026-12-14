import { redirect } from '@sveltejs/kit';
import {
	cookieName,
	setSessionCookie,
	startSession,
	type SignInError
} from '#lib/server/admin-sign-in.ts';
import { exchangeCode, type GoogleAccount } from '#lib/server/google.ts';
import { settings } from '#lib/server/settings.ts';
import type { RequestHandler } from './$types';

/**
 * Sends the browser back to the login page, which says why the sign-in didn't finish and has
 * Sign in with Google to try again. An error here would show a bare error page instead.
 */
function backToLogin(error: SignInError): never {
	redirect(303, `/admin/login?error=${error}`);
}

// Where Google sends the browser back to, with a code for the account that signed in. Only the
// owner's account, with its address verified by Google, gets a sign-in.
export const GET: RequestHandler = async ({ cookies, url }) => {
	const code = url.searchParams.get('code');
	const state = url.searchParams.get('state');
	const stateCookie = cookieName(url, 'google_state');
	const verifierCookie = cookieName(url, 'google_verifier');
	const expectedState = cookies.get(stateCookie);
	const codeVerifier = cookies.get(verifierCookie);
	cookies.delete(stateCookie, { path: '/' });
	cookies.delete(verifierCookie, { path: '/' });
	// Cancel or an error at Google, which sends no code; more than 10 minutes there, so the cookies
	// expired; or a sign-in this browser didn't start.
	if (!code || !state || !expectedState || !codeVerifier || state !== expectedState) {
		backToLogin('cancelled');
	}

	let account: GoogleAccount;
	try {
		account = await exchangeCode(url.origin, code, codeVerifier);
	} catch (error) {
		console.error('Google sign-in failed', error);
		backToLogin('failed');
	}
	const { adminEmail } = settings();
	if (!account.emailVerified || account.email.toLowerCase() !== adminEmail) {
		backToLogin('wrong-account');
	}

	const session = await startSession(adminEmail);
	setSessionCookie(cookies, url, session.token, session.expires);
	redirect(303, '/admin');
};
