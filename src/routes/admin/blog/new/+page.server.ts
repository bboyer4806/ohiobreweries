import { fail, redirect } from '@sveltejs/kit';
import { db } from '#lib/server/db.ts';
import { formValuesFrom, InvalidPost, savePost } from '#lib/server/post-form.ts';
import type { Actions } from './$types';

// Adds the post, and goes on to its page. A form that can't be saved comes back with why.
export const actions: Actions = {
	default: async ({ request }) => {
		const data = await request.formData();
		let id: number;
		try {
			id = await savePost(db(), undefined, data);
		} catch (thrown) {
			if (!(thrown instanceof InvalidPost)) throw thrown;
			return fail(400, { error: thrown.message, values: formValuesFrom(data) });
		}
		redirect(303, `/admin/blog/${id}`);
	}
};
