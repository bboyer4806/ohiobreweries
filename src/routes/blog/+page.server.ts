import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import { excerpt } from '#lib/server/markdown.ts';
import type { PageServerLoad } from './$types';

/** How many posts each of the blog's pages lists */
const POSTS_PER_PAGE = 10;

// A page of the blog: its published posts, newest first, the first ten at /blog and older ones at
// /blog?page=2 and on. Drafts are only in admin. A page the blog doesn't have isn't found.
export const load: PageServerLoad = async ({ url }) => {
	const page = pageNumber(url.searchParams.get('page'));
	const sql = db();
	const [{ count }] = await sql<[{ count: number }]>`
		select count(*)::int from posts where status = 'published'
	`;
	const pages = Math.max(1, Math.ceil(count / POSTS_PER_PAGE));
	if (page === undefined || page > pages) error(404, 'Not found');
	// The date as text, YYYY-MM-DD: postgres.js would make it a Date at midnight UTC. Posts published
	// the same day are newest first too, the last added first.
	const posts = await sql<
		{ id: number; title: string; body: string; published_on: string; cover_hash: string | null }[]
	>`
		select id, title, body, published_on::text as published_on, cover_hash
		from posts
		where status = 'published'
		order by published_on desc, id desc
		limit ${POSTS_PER_PAGE} offset ${(page - 1) * POSTS_PER_PAGE}
	`;
	return {
		posts: posts.map(({ body, ...post }) => ({ ...post, excerpt: excerpt(body) })),
		page,
		pages
	};
};

/** The page the address asks for with ?page, or the first without it. Undefined for any other. */
function pageNumber(param: string | null): number | undefined {
	if (param === null) return 1;
	return /^[1-9]\d{0,8}$/.test(param) ? Number(param) : undefined;
}
