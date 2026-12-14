import type { Page } from '@playwright/test';
import type postgres from 'postgres';
import { expect, signIn, test } from './fixtures.ts';

// Admin's brewery pages, signed in. Signing out ends every sign-in, so these tests share
// admin.e2e.ts's lock, and each deletes the sign-ins and the breweries it leaves. The site's server
// finds addresses with the real Census geocoder, so these tests never change where a brewery is:
// the database tests in breweries.e2e.ts cover that, with a stand-in for the geocoder.
test.describe.configure({ lock: 'admin_sessions' });
test.afterEach(async ({ sql }) => {
	await sql`delete from admin_sessions`;
	await sql`delete from breweries where name like 'Admin Test %'`;
});

/** An open brewery in Columbus, but for `fields`, whose names start "Admin Test" */
function brewery(fields: Record<string, unknown> = {}) {
	return {
		name: 'Admin Test Brewing',
		street: '1 High St',
		city: 'Columbus',
		county: 'Franklin',
		latitude: 39.96,
		longitude: -83,
		status: 'open',
		...fields
	};
}

/** Adds a brewery straight into the database, and returns its id */
async function addBrewery(
	sql: postgres.Sql,
	fields: Record<string, unknown> = {}
): Promise<number> {
	const [{ id }] = await sql<[{ id: number }]>`
		insert into breweries ${sql(brewery(fields))} returning id
	`;
	return id;
}

/** Waits for the app to start, so the page's forms and search work in the browser */
async function started(page: Page) {
	await expect(page.locator('#svelte-announcer')).toBeAttached();
}

test('signed out, the brewery pages go to the login page, and saving changes nothing', async ({
	page,
	sql
}) => {
	const id = await addBrewery(sql);
	for (const path of ['/admin/breweries', '/admin/breweries/new', `/admin/breweries/${id}`]) {
		await page.goto(path);
		await expect(page).toHaveURL('/admin/login');
	}
	// Posting the forms as a browser does without JavaScript.
	const headers = { origin: new URL(page.url()).origin, accept: 'text/html' };
	for (const [path, multipart] of [
		['/admin/breweries/new', { name: 'Admin Test Intruder', city: 'Akron', status: 'coming soon' }],
		[`/admin/breweries/${id}`, { name: 'Admin Test Renamed', city: 'Columbus', status: 'closed' }]
	] as const) {
		const response = await page.request.post(path, { headers, multipart, maxRedirects: 0 });
		expect(response.status()).toBe(303);
		expect(response.headers().location).toBe('/admin/login');
	}
	expect(await sql`select name, status from breweries where name like 'Admin Test %'`).toEqual([
		{ name: 'Admin Test Brewing', status: 'open' }
	]);
});

test('admin lists every brewery, and finds them by name or city', async ({ page, sql }) => {
	const off = { street: null, county: null, latitude: null, longitude: null };
	await sql`
		insert into breweries ${sql([
			brewery({ name: 'Admin Test Alpha Ales', city: 'Qxville', ...off, status: 'closed' }),
			brewery({ name: 'Admin Test Alpha Lagers', city: 'Qyville', ...off, status: 'coming soon' }),
			brewery({ name: 'Admin Test Omega Brewing' })
		])}
	`;
	const [{ count }] = await sql<[{ count: number }]>`select count(*)::int from breweries`;
	await signIn(page.context());
	await page.goto('/admin');
	await page.getByRole('main').getByRole('link', { name: 'Breweries' }).click();
	await expect(page).toHaveURL('/admin/breweries');
	await expect(page).toHaveTitle('Breweries | Admin | Ohio Breweries');
	await started(page);

	// Every brewery, whatever its status, with its city and status.
	const search = page.getByLabel('Search by name or city');
	const rows = page.getByRole('row').filter({ has: page.getByRole('cell') });
	await expect(page.getByRole('status')).toHaveText(`${count} breweries`);
	await expect(rows).toHaveCount(count);

	// By name, in any case.
	await search.fill('ADMIN TEST alpha');
	await expect(page.getByRole('status')).toHaveText(`2 of ${count} breweries`);
	await expect(rows.nth(0).getByRole('cell')).toHaveText([
		'Admin Test Alpha Ales',
		'Qxville',
		'Closed'
	]);
	await expect(rows.nth(1).getByRole('cell')).toHaveText([
		'Admin Test Alpha Lagers',
		'Qyville',
		'Coming soon'
	]);
	await expect(rows).toHaveCount(2);
	// By city.
	await search.fill('qyvil');
	await expect(rows).toHaveCount(1);
	await expect(rows.getByRole('cell').first()).toHaveText('Admin Test Alpha Lagers');
	await search.fill('no brewery is called this');
	await expect(page.getByRole('status')).toHaveText(`0 of ${count} breweries`);
	await expect(page.getByRole('table')).toHaveCount(0);

	// Each brewery links to its page.
	await search.fill('omega brewing');
	await page.getByRole('link', { name: 'Admin Test Omega Brewing' }).click();
	const [omega] = await sql`select id from breweries where name = 'Admin Test Omega Brewing'`;
	await expect(page).toHaveURL(`/admin/breweries/${omega?.id}`);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Admin Test Omega Brewing');

	// A brewery that doesn't exist isn't found.
	expect((await page.goto('/admin/breweries/999999999'))?.status()).toBe(404);
});

test('every field of a brewery can be edited, closing it included', async ({ page, sql }) => {
	const id = await addBrewery(sql, { phone: '6145550100' });
	await signIn(page.context());
	await page.goto(`/admin/breweries/${id}`);
	await expect(page).toHaveTitle('Admin Test Brewing | Admin | Ohio Breweries');
	await started(page);

	// The form shows what the brewery has now.
	await expect(page.getByLabel('Name')).toHaveValue('Admin Test Brewing');
	await expect(page.getByLabel('Status')).toHaveValue('open');
	await expect(page.getByLabel('Street address')).toHaveValue('1 High St');
	await expect(page.getByLabel('City')).toHaveValue('Columbus');
	await expect(page.getByLabel('Latitude')).toHaveValue('39.96');
	await expect(page.getByLabel('Longitude')).toHaveValue('-83');
	await expect(page.getByText('Franklin County, in Central Ohio')).toBeVisible();
	await expect(page.getByLabel('Phone')).toHaveValue('6145550100');
	await expect(page.getByLabel('Year opened')).toHaveValue('');
	await expect(page.getByLabel('Has food')).not.toBeChecked();

	// A form that can't be saved says why, keeps what was entered, and changes nothing, however
	// many times it comes back.
	await page.getByLabel('Name').fill('Admin Test Renamed');
	await page.getByLabel('Website').fill('javascript:alert(1)');
	for (const status of ['Coming soon', 'Closed']) {
		await page.getByLabel('Status').selectOption(status);
		const response = page.waitForResponse((response) => response.request().method() === 'POST');
		await page.getByRole('button', { name: 'Save' }).click();
		await response;
		await expect(page.getByRole('alert')).toHaveText(
			'Enter its website as a full address, starting with https:// or http://.'
		);
	}
	await expect(page.getByLabel('Name')).toHaveValue('Admin Test Renamed');
	await expect(page.getByLabel('Status')).toHaveValue('closed');
	expect(await sql`select name, status from breweries where id = ${id}`).toEqual([
		{ name: 'Admin Test Brewing', status: 'open' }
	]);

	await page.getByLabel('Website').fill('https://renamed.example');
	await page.getByLabel('Phone').fill('614-555-0199');
	await page.getByLabel('Year opened').fill('2014');
	await page.getByLabel('Has food').check();
	await page.getByLabel('Dog friendly').check();
	await page.getByLabel('Kid friendly').check();
	await page.getByLabel('Short description').fill('  Ales on High Street.  ');
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('status')).toHaveText('Saved.');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Admin Test Renamed');
	const saved = {
		name: 'Admin Test Renamed',
		street: '1 High St',
		city: 'Columbus',
		county: 'Franklin',
		latitude: 39.96,
		longitude: -83,
		website: 'https://renamed.example',
		phone: '614-555-0199',
		year_opened: 2014,
		has_food: true,
		dog_friendly: true,
		kid_friendly: true,
		status: 'closed',
		description: 'Ales on High Street.'
	};
	const row = () => sql`
		select name, street, city, county, latitude, longitude, website, phone, year_opened, has_food,
			dog_friendly, kid_friendly, status, description
		from breweries where id = ${id}
	`;
	expect(await row()).toEqual([saved]);

	// Saving again keeps every field as it is, and so does coming back to the page.
	const response = page.waitForResponse((response) => response.request().method() === 'POST');
	await page.getByRole('button', { name: 'Save' }).click();
	await response;
	await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
	await expect(page.getByLabel('Name')).toHaveValue('Admin Test Renamed');
	await expect(page.getByLabel('Status')).toHaveValue('closed');
	await expect(page.getByLabel('Has food')).toBeChecked();
	expect(await row()).toEqual([saved]);
	await page.reload();
	await expect(page.getByLabel('Status')).toHaveValue('closed');
	await expect(page.getByLabel('Short description')).toHaveValue('Ales on High Street.');
	await expect(page.getByLabel('Year opened')).toHaveValue('2014');
	await expect(page.getByLabel('Kid friendly')).toBeChecked();
});

test('a new brewery can be added', async ({ page, sql }) => {
	await signIn(page.context());
	await page.goto('/admin/breweries');
	await page.getByRole('link', { name: 'Add a brewery' }).click();
	await expect(page).toHaveURL('/admin/breweries/new');
	await expect(page).toHaveTitle('Add a brewery | Admin | Ohio Breweries');
	await started(page);

	// An open brewery is on the map, so it needs its address.
	await page.getByLabel('Name').fill('Admin Test Newcomer');
	await page.getByLabel('City').fill('Athens');
	await page.getByRole('button', { name: 'Add brewery' }).click();
	await expect(page.getByRole('alert')).toHaveText(
		'An open brewery is on the map, so it needs its street address.'
	);

	await page.getByLabel('Status').selectOption('Coming soon');
	await page.getByLabel('Year opened').fill('2025');
	await page.getByRole('button', { name: 'Add brewery' }).click();
	await expect(page).toHaveURL(/\/admin\/breweries\/\d+$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Admin Test Newcomer');
	const id = Number(new URL(page.url()).pathname.split('/').pop());
	expect(
		await sql`
			select name, street, city, county, latitude, longitude, year_opened, status,
				openbrewerydb_id
			from breweries where id = ${id}
		`
	).toEqual([
		{
			name: 'Admin Test Newcomer',
			street: null,
			city: 'Athens',
			county: null,
			latitude: null,
			longitude: null,
			year_opened: 2025,
			status: 'coming soon',
			openbrewerydb_id: null
		}
	]);
});

test('an uploaded image is shrunk to a JPEG, shown to the public, and can be removed', async ({
	page,
	request,
	sql
}) => {
	const id = await addBrewery(sql);
	// A screenshot of the site, 1280 by 720 pixels, is the image.
	await page.goto('/');
	const png = await page.screenshot();
	await signIn(page.context());
	await page.goto(`/admin/breweries/${id}`);
	await started(page);
	await expect(page.getByRole('img', { name: 'Admin Test Brewing' })).toHaveCount(0);

	await page.getByLabel('Upload an image').setInputFiles({
		name: 'site.png',
		mimeType: 'image/png',
		buffer: png
	});
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('status')).toHaveText('Saved.');
	await expect(page.getByLabel('Upload a new image')).toHaveValue('');

	// The browser sent it as a JPEG, 1000 pixels wide, and admin shows it.
	const [stored] = await sql<[{ image: Buffer; image_type: string }]>`
		select image, image_type from breweries where id = ${id}
	`;
	expect(stored.image_type).toBe('image/jpeg');
	expect(stored.image.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
	const shown = page.getByRole('img', { name: 'Admin Test Brewing' });
	await expect
		.poll(() => shown.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight]))
		.toEqual([1000, 563]);

	// Anyone can get it, and a browser that has it gets a 304 until it changes.
	const image = await request.get(`/breweries/${id}/image`);
	expect(image.status()).toBe(200);
	expect(image.headers()['content-type']).toBe('image/jpeg');
	expect(image.headers()['cache-control']).toBe('no-cache');
	expect(await image.body()).toEqual(stored.image);
	const again = await request.get(`/breweries/${id}/image`, {
		headers: { 'if-none-match': image.headers().etag ?? '' }
	});
	expect(again.status()).toBe(304);

	// A new image and Remove together is a mistake.
	await page.getByLabel('Upload a new image').setInputFiles({
		name: 'site.png',
		mimeType: 'image/png',
		buffer: png
	});
	await page.getByLabel('Remove the image').check();
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('alert')).toHaveText(
		'Choose a new image or remove the current one, not both.'
	);

	await page.getByLabel('Upload a new image').setInputFiles([]);
	await page.getByRole('button', { name: 'Save' }).click();
	await expect(page.getByRole('status')).toHaveText('Saved.');
	await expect(shown).toHaveCount(0);
	expect(await sql`select image, image_type from breweries where id = ${id}`).toEqual([
		{ image: null, image_type: null }
	]);
	expect((await request.get(`/breweries/${id}/image`)).status()).toBe(404);
});
