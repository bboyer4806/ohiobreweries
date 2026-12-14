import { building } from '$app/env';
import { redirect, type RequestEvent } from '@sveltejs/kit';
import { signedIn } from '#lib/server/admin-sign-in.ts';
import { db } from '#lib/server/db.ts';
import { migrate } from '#lib/server/schema.ts';
import { settings } from '#lib/server/settings.ts';
import type { Handle, ServerInit } from '@sveltejs/kit/hooks';

// The app reads its settings, sets up its database connection and brings the database's schema up
// to date when it starts, so it refuses to start without its settings or DATABASE_URL, or with a
// schema it can't apply, instead of failing on the first request that needs them. Only the build
// runs without them.
export const init: ServerInit = async () => {
	if (building) return;
	settings();
	const sql = db();
	// adapter-node emits this once it has stopped taking requests, on SIGTERM (as when Dokku retires
	// an old container) or SIGINT. Open connections would keep the process running until it's killed.
	process.on('sveltekit:shutdown', () => sql.end());
	await migrate(sql);
};

// Only the owner, signed in, gets an admin page. Anyone else goes to the login page. Checked here,
// rather than in a layout's load, which doesn't guard form actions or endpoints.
export const handle: Handle = async ({ event, resolve }) => {
	const route = event.route.id;
	if (!within(route, '/admin')) return resolve(event);
	const response =
		within(route, '/admin/login') || (await signedIn(event.cookies, event.url))
			? await resolve(event)
			: toLogin(event);
	// A browser keeps pages and redirects that don't say how long to, and reuses them when going
	// Back. Signing in or out changes what admin answers, so a kept answer could show an admin page
	// after signing out, or send the browser back and forth between admin and the login page.
	response.headers.set('cache-control', 'no-store');
	return response;
};

/**
 * Whether a route is `path` or below it. It checks the route rather than the address, so an
 * address SvelteKit decodes to an admin page, such as /%61dmin, is locked too. An address with no
 * route gets a 404.
 */
function within(route: string | null, path: string): boolean {
	return route === path || !!route?.startsWith(`${path}/`);
}

/** Sends a browser that isn't signed in to the login page */
function toLogin(event: RequestEvent): Response {
	// SvelteKit's code in the browser asks for a page's data, and can post forms, itself, and reads
	// SvelteKit's redirect in reply. Going to a page gets a plain redirect instead, which handle can
	// mark no-store: a redirect thrown here skips handle.
	if (event.isDataRequest || event.request.method !== 'GET') redirect(303, '/admin/login');
	return new Response(null, { status: 303, headers: { location: '/admin/login' } });
}
