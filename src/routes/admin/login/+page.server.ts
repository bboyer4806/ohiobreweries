import { redirect } from '@sveltejs/kit';
import { signedIn, type SignInError } from '#lib/server/admin-sign-in.ts';
import type { PageServerLoad } from './$types';

// What the page says when a sign-in sent the browser back with why it didn't finish. A missing or
// unknown reason says nothing, so the page never shows text from the address.
const messages: Record<SignInError, string> = {
	cancelled: 'Sign-in was cancelled or took too long. Please try again.',
	failed: "Google sign-in didn't work. Please try again.",
	'wrong-account': "That Google account can't sign in. Only the site owner's account can."
};

export const load: PageServerLoad = async ({ cookies, url }) => {
	// Also after going back to Google's account chooser once signed in, which comes back without the
	// cookies the sign-in used up.
	if (await signedIn(cookies, url)) redirect(303, '/admin');
	const error = url.searchParams.get('error');
	const known = error !== null && Object.hasOwn(messages, error);
	return { message: known ? messages[error as SignInError] : null };
};
