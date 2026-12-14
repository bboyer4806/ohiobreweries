import { fail, redirect } from '@sveltejs/kit';
import { formValuesFrom, InvalidBrewery, saveBrewery } from '#lib/server/brewery-form.ts';
import * as census from '#lib/server/census.ts';
import { db } from '#lib/server/db.ts';
import type { Actions } from './$types';

// Adds the brewery, and goes on to its page. A form that can't be saved comes back with why.
export const actions: Actions = {
	default: async ({ request }) => {
		const data = await request.formData();
		let id: number;
		try {
			id = await saveBrewery(db(), undefined, data, census);
		} catch (thrown) {
			if (!(thrown instanceof InvalidBrewery)) throw thrown;
			return fail(400, { error: thrown.message, values: formValuesFrom(data) });
		}
		redirect(303, `/admin/breweries/${id}`);
	}
};
