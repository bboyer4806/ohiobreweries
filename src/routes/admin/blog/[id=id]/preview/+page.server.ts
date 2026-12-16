import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import { renderMarkdown } from '#lib/server/markdown.ts';
import { findPost } from '#lib/server/post-form.ts';
import type { PageServerLoad } from './$types';

// The post as it was last saved, drafts included, as the blog shows it.
export const load: PageServerLoad = async ({ params }) => {
	const found = await findPost(db(), params.id);
	if (!found) error(404, 'Not found');
	const { body, ...post } = found;
	return { post, html: renderMarkdown(body) };
};
