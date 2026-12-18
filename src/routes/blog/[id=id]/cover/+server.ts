import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import { imageResponse, type StoredImage } from '#lib/server/image-response.ts';
import type { RequestHandler } from './$types';

// A published post's cover image, for the blog. Pages ask for it at blogCoverUrl(), whose hash they
// ignore here. A draft's cover is only admin's (/admin/blog/[id]/cover), so it isn't found here,
// and a browser that kept a cover gets a 404 once its post is a draft again, since it checks.
export const GET: RequestHandler = async ({ params }) => {
	const [cover] = await db()<StoredImage[]>`
		select cover as bytes, cover_type as type, cover_hash as hash
		from posts
		where id = ${params.id} and status = 'published' and cover is not null
	`;
	if (!cover) error(404, 'Not found');
	return imageResponse(cover);
};
