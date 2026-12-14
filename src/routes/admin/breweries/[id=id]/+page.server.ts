import { error, fail } from '@sveltejs/kit';
import {
	findBrewery,
	formValues,
	formValuesFrom,
	InvalidBrewery,
	saveBrewery
} from '#lib/server/brewery-form.ts';
import * as census from '#lib/server/census.ts';
import { db } from '#lib/server/db.ts';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params }) => {
	const brewery = await findBrewery(db(), params.id);
	if (!brewery) error(404, 'Not found');
	return { brewery, values: formValues(brewery) };
};

// Saves the brewery, and stays on its page. A form that can't be saved comes back with why.
export const actions: Actions = {
	default: async ({ params, request }) => {
		const stored = await findBrewery(db(), params.id);
		if (!stored) error(404, 'Not found');
		const data = await request.formData();
		try {
			await saveBrewery(db(), stored, data, census);
		} catch (thrown) {
			if (!(thrown instanceof InvalidBrewery)) throw thrown;
			return fail(400, { error: thrown.message, values: formValuesFrom(data) });
		}
		return { saved: true };
	}
};
