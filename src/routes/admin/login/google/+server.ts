import { redirect } from '@sveltejs/kit';
import { cookieName } from '#lib/server/admin-sign-in.ts';
import { authorizationUrl, randomToken } from '#lib/server/google.ts';
import type { RequestHandler } from './$types';

// Sends the browser to Google to sign in. It keeps the state and code verifier the sign-in starts
// with for 10 minutes, for the callback to check.
export const GET: RequestHandler = ({ cookies, url }) => {
	const state = randomToken();
	const codeVerifier = randomToken();
	const options = { path: '/', httpOnly: true, sameSite: 'lax', maxAge: 10 * 60 } as const;
	cookies.set(cookieName(url, 'google_state'), state, options);
	cookies.set(cookieName(url, 'google_verifier'), codeVerifier, options);
	redirect(302, authorizationUrl(url.origin, state, codeVerifier), {
		external: ['https://accounts.google.com']
	});
};
