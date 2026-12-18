import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import { renderMarkdown } from '#lib/server/markdown.ts';
import type { PageServerLoad } from './$types';

// A published post, as the blog shows it. A draft is only in admin, so it isn't found here.
export const load: PageServerLoad = async ({ params }) => {
	// The date as text, YYYY-MM-DD: postgres.js would make it a Date at midnight UTC.
	const [found] = await db()<
		{ id: number; title: string; body: string; published_on: string; cover_hash: string | null }[]
	>`
		select id, title, body, published_on::text as published_on, cover_hash
		from posts
		where id = ${params.id} and status = 'published'
	`;
	if (!found) error(404, 'Not found');
	const { body, ...post } = found;
	return { post, html: renderMarkdown(body) };
};
