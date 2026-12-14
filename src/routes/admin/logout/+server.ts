import { redirect } from '@sveltejs/kit';
import { cookieName, endAllSessions } from '#lib/server/admin-sign-in.ts';
import type { RequestHandler } from './$types';

// Signing out ends every sign-in to admin, in every browser, so it also ends one left open on
// another device. Then it goes back to the public site.
export const POST: RequestHandler = async ({ cookies, url }) => {
	await endAllSessions();
	cookies.delete(cookieName(url, 'admin_session'), { path: '/' });
	redirect(303, '/');
};
