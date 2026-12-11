import { text } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';

// The health page. Dokku checks it before it switches traffic to a new version (app.json), and the
// deploy checks it after. It answers 200 only once the database answers a query; if the query
// fails, the request fails, so a version that can't reach the database never goes live.
export async function GET() {
	await db()`select 1`;
	return text('Database connected');
}
