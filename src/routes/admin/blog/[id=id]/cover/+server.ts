import { error } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import type { RequestHandler } from './$types';

// A post's cover image, for admin's form and preview, drafts' included. Being in admin, it's only
// for the owner, and no browser keeps it (hooks.server.ts). Pages ask for it at coverUrl(), whose
// hash, ignored here, changes with the image, so a new one shows without a reload.
export const GET: RequestHandler = async ({ params }) => {
	const [found] = await db()<{ cover: Buffer; cover_type: string }[]>`
		select cover, cover_type from posts where id = ${params.id} and cover is not null
	`;
	if (!found) error(404, 'Not found');
	return new Response(new Uint8Array(found.cover), {
		headers: {
			'content-type': found.cover_type,
			// Shown only as the image type it's stored with, never as anything a browser guesses.
			'x-content-type-options': 'nosniff'
		}
	});
};
