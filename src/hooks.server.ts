import { building } from '$app/env';
import { db } from '#lib/server/db.ts';
import type { ServerInit } from '@sveltejs/kit/hooks';

// The app sets up its database connection when it starts, so it refuses to start without
// DATABASE_URL instead of failing on the first request that needs it. Only the build runs without it.
export const init: ServerInit = () => {
	if (building) return;
	const sql = db();
	// adapter-node emits this once it has stopped taking requests, on SIGTERM (as when Dokku retires
	// an old container) or SIGINT. Open connections would keep the process running until it's killed.
	process.on('sveltekit:shutdown', () => sql.end());
};
