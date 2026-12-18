import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import { imageResponse, type StoredImage } from '#lib/server/image-response.ts';
import type { RequestHandler } from './$types';

// A brewery's image, for admin's form and the public map card and breweries list. Pages ask for it
// at imageUrl(), whose hash they ignore here.
export const GET: RequestHandler = async ({ params }) => {
	const [image] = await db()<StoredImage[]>`
		select image as bytes, image_type as type, image_hash as hash
		from breweries
		where id = ${params.id} and image is not null
	`;
	if (!image) error(404, 'Not found');
	return imageResponse(image);
};
