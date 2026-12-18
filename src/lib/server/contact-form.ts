// The Contact page's form (AGENTS.md, "The contact page"): what it holds, and how it's checked.

/** The Contact page's form. A form that can't be sent comes back with what was entered. */
export interface ContactFormValues {
	name: string;
	email: string;
	message: string;
}

/** The form as the browser sent it */
export function formValuesFrom(data: FormData): ContactFormValues {
	const text = (name: string) => {
		const value = data.get(name);
		return typeof value === 'string' ? value : '';
	};
	return { name: text('name'), email: text('email'), message: text('message') };
}

/** Why the form can't be sent, said so the visitor can fix it */
export class InvalidMessage extends Error {}

/**
 * The form's message, checked and trimmed. Throws InvalidMessage if a field is missing or the
 * email address is badly formed. The browser checks the same before it sends the form, so this
 * catches what gets past it: a field of only spaces, or a form that didn't come from a browser.
 */
export function checkMessage(values: ContactFormValues): ContactFormValues {
	const name = values.name.trim();
	const email = values.email.trim();
	// Browsers send a text area's line breaks as \r\n.
	const message = values.message.replace(/\r\n?/g, '\n').trim();
	if (!name) throw new InvalidMessage('Enter your name.');
	if (!email) throw new InvalidMessage('Enter your email address.');
	if (!EMAIL.test(email)) {
		throw new InvalidMessage('Enter an email address such as name@example.com.');
	}
	if (!message) throw new InvalidMessage('Write your message.');
	return { name, email, message };
}

/**
 * A well-formed email address, as HTML defines one for an email field
 * (https://html.spec.whatwg.org/multipage/input.html#valid-e-mail-address), so the server and the
 * browser agree on which are.
 */
const EMAIL =
	/^[a-zA-Z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
