/** An image stored in the database: its bytes, its media type, such as image/jpeg, and its hash */
export interface StoredImage {
	bytes: Buffer;
	type: string;
	hash: string;
}

/**
 * An image stored in the database, such as a brewery's or a published post's cover, as the site
 * serves it to anyone. Pages ask for it at an address that carries its hash, which changes with
 * the image, so a page shows a new one without a reload. A browser checks with the site each time
 * it shows the image, and while it hasn't changed, SvelteKit answers with a 304 without it, as it
 * does any answer whose ETag the browser already has.
 */
export function imageResponse(image: StoredImage): Response {
	return new Response(new Uint8Array(image.bytes), {
		headers: {
			'cache-control': 'no-cache',
			etag: `"${image.hash}"`,
			'content-type': image.type,
			// Shown only as the image type it's stored with, never as anything a browser guesses.
			'x-content-type-options': 'nosniff'
		}
	});
}
