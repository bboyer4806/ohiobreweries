import { fail } from '@sveltejs/kit';
import { checkMessage, formValuesFrom, InvalidMessage } from '#lib/server/contact-form.ts';
import type { Actions } from './$types';

// Checks the visitor's message. A form that can't be sent comes back with why.
export const actions: Actions = {
	default: async ({ request }) => {
		const values = formValuesFrom(await request.formData());
		try {
			checkMessage(values);
		} catch (thrown) {
			if (!(thrown instanceof InvalidMessage)) throw thrown;
			return fail(400, { error: thrown.message, values });
		}
		// Emailing the message to the site's owner, and the spam check, wait on how the owner wants
		// them done.
		throw new Error('Sending messages is not built yet');
	}
};
