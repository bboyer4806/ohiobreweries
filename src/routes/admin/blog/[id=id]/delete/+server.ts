import { redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import type { RequestHandler } from './$types';

// Deletes a post, once its page has asked to be sure, and goes back to the list of posts.
export const POST: RequestHandler = async ({ params }) => {
	await db()`delete from posts where id = ${params.id}`;
	redirect(303, '/admin/blog');
};
