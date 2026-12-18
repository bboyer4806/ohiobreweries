import type { Locator, Page } from '@playwright/test';
import { notSendingYet } from '#lib/contact.ts';
import { checkMessage, InvalidMessage, type ContactFormValues } from '#lib/server/contact-form.ts';
import { expect, started, test } from './fixtures.ts';

// The Contact page and its form (AGENTS.md, "The contact page").

/** A message that passes the checks, as the browser sends it */
const filled: ContactFormValues = {
	name: 'Sam Smith',
	email: 'sam@example.com',
	message: 'Hello.'
};

test("the Contact page has a form with name, email and message, which doesn't send yet", async ({
	page
}) => {
	await page.goto('/contact');
	await expect(page).toHaveTitle('Contact | Ohio Breweries');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Contact');
	await expect(page.getByText(notSendingYet)).toBeVisible();
	await expect(page.getByLabel('Name')).toHaveAttribute('autocomplete', 'name');
	await expect(page.getByLabel('Email')).toHaveAttribute('type', 'email');
	await expect(page.getByLabel('Message')).toHaveJSProperty('tagName', 'TEXTAREA');
	await expect(page.getByRole('button', { name: 'Send message' })).toBeEnabled();
});

/** What the browser makes of a field: missing, not an email address, and flagged as either */
function validity(field: Locator) {
	return field.evaluate((element: HTMLInputElement | HTMLTextAreaElement) => ({
		missing: element.validity.valueMissing,
		notEmail: element.validity.typeMismatch,
		flagged: element.matches(':user-invalid')
	}));
}

/** The form's requests, which the page sends to the server */
function posts(page: Page): string[] {
	const sent: string[] = [];
	page.on('request', (request) => {
		if (request.method() === 'POST') sent.push(request.url());
	});
	return sent;
}

test('the browser flags missing fields and a badly formed email, and sends nothing', async ({
	page
}) => {
	const sent = posts(page);
	await page.goto('/contact');
	await started(page);
	const name = page.getByLabel('Name');
	const email = page.getByLabel('Email');
	const message = page.getByLabel('Message');
	const send = page.getByRole('button', { name: 'Send message' });

	// With nothing filled in, every field is flagged, and the first takes the focus.
	await send.click();
	await expect(name).toBeFocused();
	const missing = { missing: true, notEmail: false, flagged: true };
	for (const field of [name, email, message]) expect(await validity(field)).toEqual(missing);

	// With a badly formed email, only the email is flagged.
	await name.fill(filled.name);
	await message.fill(filled.message);
	const notEmail = { missing: false, notEmail: true, flagged: true };
	for (const address of ['sam', 'sam@', '@example.com', 'sam@example..com', 'sam s@example.com']) {
		await email.fill(address);
		await send.click();
		await expect(email).toBeFocused();
		expect(await validity(email), address).toEqual(notEmail);
	}
	const fine = { missing: false, notEmail: false, flagged: false };
	for (const field of [name, message]) expect(await validity(field)).toEqual(fine);
	expect(sent).toEqual([]);
});

/** What the server's check finds wrong with the form's message, or undefined if nothing */
function problem(values: Partial<ContactFormValues>): string | undefined {
	try {
		checkMessage({ ...filled, ...values });
	} catch (error) {
		if (error instanceof InvalidMessage) return error.message;
		throw error;
	}
	return undefined;
}

test('the server takes the email addresses the browser does, and no others', async ({ page }) => {
	await page.goto('/contact');
	const email = page.getByLabel('Email');
	const addresses: [string, boolean][] = [
		['sam@example.com', true],
		['  sam@example.com  ', true],
		['first.last+beer@mail.example.co.uk', true],
		["o'brien@example.com", true],
		['SAM@EXAMPLE.COM', true],
		['sam@localhost', true],
		['sam', false],
		['sam@', false],
		['@example.com', false],
		['sam@example..com', false],
		['sam@.example.com', false],
		['sam@example.com.', false],
		['sam@-example.com', false],
		['sam@example-.com', false],
		['sam@exam_ple.com', false],
		['sam smith@example.com', false],
		['"sam"@example.com', false],
		['sam@[127.0.0.1]', false],
		['sam@example.com, kim@example.com', false]
	];
	for (const [address, taken] of addresses) {
		const browserTakes = await email.evaluate((input: HTMLInputElement, value) => {
			input.value = value;
			return !input.validity.typeMismatch;
		}, address);
		expect(browserTakes, address).toBe(taken);
		expect(problem({ email: address }) === undefined, address).toBe(taken);
	}
});

test('the server checks every field, and trims them', () => {
	expect(
		checkMessage({
			name: '  Sam Smith ',
			email: ' sam@example.com ',
			message: '\r\nHello.\r\n\r\nGoodbye. \r\n'
		})
	).toEqual({ name: 'Sam Smith', email: 'sam@example.com', message: 'Hello.\n\nGoodbye.' });

	const problems: [Partial<ContactFormValues>, string][] = [
		[{ name: ' ' }, 'Enter your name.'],
		[{ email: '' }, 'Enter your email address.'],
		[{ email: 'sam' }, 'Enter an email address such as name@example.com.'],
		[{ message: ' \r\n ' }, 'Write your message.']
	];
	for (const [values, message] of problems) expect(problem(values)).toBe(message);
});

test("the server says what to fix, or that it isn't sending yet, and keeps what was entered", async ({
	browser,
	page
}) => {
	const withoutScripts = await browser.newContext({ javaScriptEnabled: false });
	try {
		for (const tab of [page, await withoutScripts.newPage()]) {
			await tab.goto('/contact');
			if (tab === page) await started(tab);
			const name = tab.getByLabel('Name');
			const email = tab.getByLabel('Email');
			const message = tab.getByLabel('Message');
			const send = tab.getByRole('button', { name: 'Send message' });

			// Spaces fill a required field as far as the browser can tell.
			await name.fill('   ');
			await email.fill(filled.email);
			await message.fill('Hello.\nGoodbye.');
			await send.click();
			await expect(tab.getByRole('alert')).toHaveText('Enter your name.');
			await expect(name).toHaveValue('   ');
			await expect(email).toHaveValue(filled.email);
			await expect(message).toHaveValue('Hello.\nGoodbye.');
			await expect(send).toBeEnabled();

			// A message that passes the checks gets the note above the form, not a thank-you.
			await name.fill(filled.name);
			await send.click();
			await expect(tab.getByRole('alert')).toHaveText(notSendingYet);
			await expect(name).toHaveValue(filled.name);
			await expect(email).toHaveValue(filled.email);
			await expect(message).toHaveValue('Hello.\nGoodbye.');
			await expect(send).toBeEnabled();
		}
	} finally {
		await withoutScripts.close();
	}

	// The server answers that it can't send it, as a browser without JavaScript posts it.
	const response = await page.request.post('/contact', {
		headers: { origin: new URL(page.url()).origin, accept: 'text/html' },
		form: { ...filled }
	});
	expect(response.status()).toBe(503);
});
