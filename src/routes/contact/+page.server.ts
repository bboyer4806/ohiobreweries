import { fail } from '@sveltejs/kit';
import { notSendingYet } from '#lib/contact.ts';
import { checkMessage, formValuesFrom, InvalidMessage } from '#lib/server/contact-form.ts';
import type { Actions } from './$types';

// Checks the visitor's message. A form that can't be sent comes back with why, and for now so does
// one that can, unsent, as the form doesn't send messages yet.
export const actions: Actions = {
	default: async ({ request }) => {
		const values = formValuesFrom(await request.formData());
		try {
			checkMessage(values);
		} catch (thrown) {
			if (!(thrown instanceof InvalidMessage)) throw thrown;
			return fail(400, { error: thrown.message, values });
		}
		return fail(503, { error: notSendingYet, values });
	}
};
