import { error, fail } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import {
	findPost,
	formValues,
	formValuesFrom,
	InvalidPost,
	savePost
} from '#lib/server/post-form.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const post = await findPost(db(), params.id);
	if (!post) error(404, 'Not found');
	return { post, values: formValues(post) };
};

// Saves the post, and stays on its page. A form that can't be saved comes back with why. Deleting
// it is ./delete's.
export const actions: Actions = {
	default: async ({ params, request }) => {
		const stored = await findPost(db(), params.id);
		if (!stored) error(404, 'Not found');
		const data = await request.formData();
		try {
			await savePost(db(), stored, data);
		} catch (thrown) {
			if (!(thrown instanceof InvalidPost)) throw thrown;
			return fail(400, { error: thrown.message, values: formValuesFrom(data) });
		}
		return { saved: true };
	}
};
