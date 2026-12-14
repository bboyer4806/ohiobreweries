import { db } from '#lib/server/db.ts';
import type { Status } from '#lib/posts.ts';
import type { PageServerLoad } from './$types';

// Every post, drafts included, newest first: drafts without a publish date, then by date.
export const load: PageServerLoad = async () => {
	const posts = await db()<
		{ id: number; title: string; status: Status; published_on: string | null }[]
	>`
		select id, title, status, published_on::text as published_on
		from posts
		order by published_on desc nulls first, id desc
	`;
	return { posts: [...posts] };
};
