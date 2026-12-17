import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import type { RequestHandler } from './$types';

// A brewery's image, for admin's form and the public map card and breweries list. Pages ask for it
// at imageUrl(), whose hash they ignore here. A browser checks with the site each time it shows
// the image, so a new one shows at once, and gets a 304 without the image while it hasn't changed.
export const GET: RequestHandler = async ({ params, request }) => {
	const [found] = await db()<{ image: Buffer; image_type: string; image_hash: string }[]>`
		select image, image_type, image_hash
		from breweries
		where id = ${params.id} and image is not null
	`;
	if (!found) error(404, 'Not found');
	const etag = `"${found.image_hash}"`;
	const headers = {
		'cache-control': 'no-cache',
		etag,
		'content-type': found.image_type,
		// Shown only as the image type it's stored with, never as anything a browser guesses.
		'x-content-type-options': 'nosniff'
	};
	if (request.headers.get('if-none-match') === etag) {
		return new Response(null, { status: 304, headers });
	}
	return new Response(new Uint8Array(found.image), { headers });
};
