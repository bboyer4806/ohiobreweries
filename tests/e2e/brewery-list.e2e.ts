import { createHash } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';
import type postgres from 'postgres';
import { howLongOpen, imageUrl, type Region } from '#lib/breweries.ts';
import { everyBrewery, readView, viewQuery, type View } from '#lib/brewery-list.ts';
import { expect, started, test } from './fixtures.ts';

// The breweries page, which lists every open brewery, to search, filter and sort. These tests add
// breweries, whose names start "List Test", which the map pins and admin's list counts, so they
// share a lock with home.e2e.ts and admin-breweries.e2e.ts. The page lists any other breweries in
// the database too, so the tests search for theirs.
test.describe.configure({ lock: 'breweries' });
test.afterEach(async ({ sql }) => {
	await sql`delete from breweries where name like 'List Test %'`;
});

/** A county in each of Ohio's regions, which gives a brewery its region */
const counties: Record<Region, string> = {
	Northwest: 'Lucas',
	Northeast: 'Cuyahoga',
	Central: 'Franklin',
	Southwest: 'Hamilton',
	Southeast: 'Athens'
};

/** What a test may give a brewery besides its name */
type Fields = Partial<{
	city: string;
	region: Region;
	status: string;
	website: string;
	years_open: number;
	has_food: boolean;
	dog_friendly: boolean;
	kid_friendly: boolean;
	image: Buffer;
}>;

/** Adds breweries straight into the database: open ones in Columbus, but for their fields */
async function addBreweries(sql: postgres.Sql, breweries: ({ name: string } & Fields)[]) {
	const thisYear = new Date().getFullYear();
	const rows = breweries.map((brewery) => ({
		name: brewery.name,
		street: '1 Main St',
		city: brewery.city ?? 'Columbus',
		county: counties[brewery.region ?? 'Central'],
		latitude: 39.96,
		longitude: -83,
		status: brewery.status ?? 'open',
		website: brewery.website ?? null,
		year_opened: brewery.years_open === undefined ? null : thisYear - brewery.years_open,
		has_food: brewery.has_food ?? false,
		dog_friendly: brewery.dog_friendly ?? false,
		kid_friendly: brewery.kid_friendly ?? false,
		image: brewery.image ?? null,
		image_type: brewery.image ? 'image/jpeg' : null
	}));
	const added = await sql<{ id: number }[]>`insert into breweries ${sql(rows)} returning id`;
	return added.map(({ id }) => id);
}

/** How many open breweries the database has, which the page lists */
async function openBreweries(sql: postgres.Sql): Promise<number> {
	const [{ count }] = await sql<[{ count: number }]>`
		select count(*)::int from breweries where status = 'open'
	`;
	return count;
}

/** The brewery's entry in the list */
function entry(page: Page, name: string) {
	return page
		.getByRole('article')
		.filter({ has: page.getByRole('heading', { name, exact: true }) });
}

/** The names of the breweries listed, in order */
function names(page: Page) {
	return page.getByRole('article').getByRole('heading');
}

test('the header links to a list of every open brewery, which shows each at a glance', async ({
	page,
	sql
}) => {
	// A screenshot of the blank page is a brewery's image.
	const image = await page.screenshot({ type: 'jpeg' });
	const [pictured] = await addBreweries(sql, [
		{
			name: 'List Test Pictured',
			website: 'https://pictured.example/',
			years_open: 12,
			has_food: true,
			dog_friendly: true,
			image
		},
		{ name: 'List Test Plain', city: 'Athens', region: 'Southeast' },
		{ name: 'List Test Closed', status: 'closed' },
		{ name: 'List Test Coming Soon', status: 'coming soon' }
	]);
	const count = await openBreweries(sql);
	await page.goto('/');
	await started(page);
	await page.getByRole('navigation').getByRole('link', { name: 'Breweries', exact: true }).click();
	await expect(page).toHaveURL('/breweries');
	await expect(page).toHaveTitle('Breweries | Ohio Breweries');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Breweries');

	// Every open brewery, and no closed brewery or one coming soon.
	await expect(page.getByRole('status')).toHaveText(`${count} breweries`);
	await expect(page.getByRole('article')).toHaveCount(count);
	await expect(entry(page, 'List Test Closed')).toHaveCount(0);
	await expect(entry(page, 'List Test Coming Soon')).toHaveCount(0);

	// A brewery's image, name, city and region, how long it's been open, and what it offers: food
	// and dogs, but not kids. It links to its website, in a new tab.
	await page.getByLabel('Search by name or city').fill('list test');
	await expect(names(page)).toHaveText(['List Test Pictured', 'List Test Plain']);
	const shown = entry(page, 'List Test Pictured');
	const photo = shown.locator('.image img');
	const hash = createHash('md5').update(image).digest('hex');
	await expect(photo).toHaveAttribute('src', imageUrl(pictured!, hash));
	await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1280);
	await expect(shown).toContainText('Columbus, Central Ohio');
	await expect(shown).toContainText('Open 12 years');
	await expect(shown.getByRole('img', { name: 'Has food' })).toBeVisible();
	await expect(shown.getByRole('img', { name: 'Dog friendly' })).toBeVisible();
	await expect(shown.getByRole('img', { name: 'Kid friendly' })).toHaveCount(0);
	const website = shown.getByRole('link', { name: 'Website' });
	await expect(website).toHaveAttribute('href', 'https://pictured.example/');
	await expect(website).toHaveAttribute('target', '_blank');

	// One without an image shows its initials in its place. Without a year it opened, anything it
	// offers or a website, it shows only its city and region.
	const plain = entry(page, 'List Test Plain');
	await expect(plain.locator('.image')).toHaveText('LT');
	await expect(plain.locator('.image img')).toHaveCount(0);
	await expect(plain.locator('p')).toHaveText(['Athens, Southeast Ohio']);
	await expect(plain.getByRole('img')).toHaveCount(0);
	await expect(plain.getByRole('link')).toHaveCount(0);
});

test('the list sorts by name, city, or how long breweries have been open', async ({
	page,
	sql
}) => {
	await addBreweries(sql, [
		{ name: 'List Test Amber', city: 'Zanesville', years_open: 5 },
		{ name: 'List Test Bock', city: 'Akron', years_open: 30 },
		{ name: 'List Test Cream', city: 'Marion' },
		{ name: 'List Test Dunkel', city: 'Dayton', years_open: 1 }
	]);
	await page.goto('/breweries');
	await started(page);
	await page.getByLabel('Search by name or city').fill('list test');
	const sort = page.getByLabel('Sort by');

	// By name, at first.
	await expect(sort).toHaveValue('name');
	await expect(names(page)).toHaveText([
		'List Test Amber',
		'List Test Bock',
		'List Test Cream',
		'List Test Dunkel'
	]);

	await sort.selectOption('City');
	await expect(names(page)).toHaveText([
		'List Test Bock',
		'List Test Dunkel',
		'List Test Cream',
		'List Test Amber'
	]);
	await expect(page).toHaveURL('/breweries?search=list+test&sort=city');

	// By how long they've been open, with a brewery whose age isn't known last either way.
	await sort.selectOption('Newest first');
	await expect(names(page)).toHaveText([
		'List Test Dunkel',
		'List Test Amber',
		'List Test Bock',
		'List Test Cream'
	]);
	await expect(page).toHaveURL('/breweries?search=list+test&sort=newest');
	await sort.selectOption('Oldest first');
	await expect(names(page)).toHaveText([
		'List Test Bock',
		'List Test Amber',
		'List Test Dunkel',
		'List Test Cream'
	]);
	await expect(page).toHaveURL('/breweries?search=list+test&sort=oldest');

	// The address leaves out the order it starts in.
	await sort.selectOption('Name');
	await expect(page).toHaveURL('/breweries?search=list+test');
});

test('filters combine, the count follows them, and one control clears them all', async ({
	page,
	sql
}) => {
	await addBreweries(sql, [
		{ name: 'List Test Food', years_open: 3, has_food: true },
		{ name: 'List Test Dogs', years_open: 10, dog_friendly: true },
		{ name: 'List Test Kids', region: 'Northeast', years_open: 20, kid_friendly: true },
		{
			name: 'List Test All Three',
			region: 'Northeast',
			years_open: 8,
			has_food: true,
			dog_friendly: true,
			kid_friendly: true
		},
		{ name: 'List Test Ageless', has_food: true, dog_friendly: true, kid_friendly: true }
	]);
	const count = await openBreweries(sql);
	await page.goto('/breweries');
	await started(page);
	const status = page.getByRole('status');
	const search = page.getByLabel('Search by name or city');

	// The search finds names in any case, however quickly they're typed.
	await search.pressSequentially('LIST test', { delay: 0 });
	await expect(search).toHaveValue('LIST test');
	await expect(names(page)).toHaveCount(5);

	// Each filter narrows what the others leave.
	await page.getByLabel('Has food').check();
	await expect(names(page)).toHaveText([
		'List Test Ageless',
		'List Test All Three',
		'List Test Food'
	]);
	await expect(status).toHaveText(`3 of ${count} breweries`);
	await page.getByLabel('Dog friendly').check();
	await expect(names(page)).toHaveText(['List Test Ageless', 'List Test All Three']);
	await page.getByLabel('Region').selectOption('Northeast Ohio');
	await expect(names(page)).toHaveText(['List Test All Three']);
	await expect(status).toHaveText(`1 of ${count} breweries`);
	await expect(page).toHaveURL('/breweries?search=LIST+test&region=Northeast&food=yes&dogs=yes');

	// The range of years open is inclusive, and leaves out a brewery whose age isn't known.
	await page.getByLabel('Region').selectOption('All of Ohio');
	await expect(names(page)).toHaveText(['List Test Ageless', 'List Test All Three']);
	await page.getByLabel('At least').fill('8');
	await expect(names(page)).toHaveText(['List Test All Three']);
	await page.getByLabel('Has food').uncheck();
	await page.getByLabel('Dog friendly').uncheck();
	await expect(names(page)).toHaveText(['List Test All Three', 'List Test Dogs', 'List Test Kids']);
	await page.getByLabel('At most').fill('10');
	await expect(names(page)).toHaveText(['List Test All Three', 'List Test Dogs']);
	await page.getByLabel('Kid friendly').check();
	await expect(names(page)).toHaveText(['List Test All Three']);
	await expect(status).toHaveText(`1 of ${count} breweries`);
	await page.getByLabel('Sort by').selectOption('Oldest first');
	await expect(page).toHaveURL(
		'/breweries?search=LIST+test&kids=yes&min_years=8&max_years=10&sort=oldest'
	);

	// One control clears the search and every filter, and keeps the order.
	await page.getByRole('button', { name: 'Clear filters' }).click();
	await expect(status).toHaveText(`${count} breweries`);
	await expect(page.getByRole('article')).toHaveCount(count);
	await expect(page).toHaveURL('/breweries?sort=oldest');
	for (const field of ['Search by name or city', 'Region', 'At least', 'At most']) {
		await expect(page.getByLabel(field)).toHaveValue('');
	}
	for (const box of ['Has food', 'Dog friendly', 'Kid friendly']) {
		await expect(page.getByLabel(box)).not.toBeChecked();
	}
	await expect(page.getByLabel('Sort by')).toHaveValue('oldest');
});

test('an address with a view shows that view, even before the page starts in the browser', async ({
	browser,
	page,
	sql
}) => {
	await addBreweries(sql, [
		{ name: 'List Test Old Pub', region: 'Northeast', years_open: 25, has_food: true },
		{ name: 'List Test Young Pub', region: 'Northeast', years_open: 6, has_food: true },
		{ name: 'List Test Old Taproom', region: 'Northeast', years_open: 30 },
		{ name: 'List Test Far Pub', region: 'Southwest', years_open: 15, has_food: true }
	]);
	const address =
		'/breweries?search=list+test&region=Northeast&food=yes&min_years=5&max_years=40&sort=oldest';
	const withoutScripts = await browser.newContext({ javaScriptEnabled: false });
	try {
		// As the server renders it, and once the page starts in the browser.
		for (const tab of [await withoutScripts.newPage(), page]) {
			await tab.goto(address);
			await expect(names(tab)).toHaveText(['List Test Old Pub', 'List Test Young Pub']);
			await expect(tab.getByLabel('Search by name or city')).toHaveValue('list test');
			await expect(tab.getByLabel('Region')).toHaveValue('Northeast');
			await expect(tab.getByLabel('Has food')).toBeChecked();
			await expect(tab.getByLabel('Dog friendly')).not.toBeChecked();
			await expect(tab.getByLabel('At least')).toHaveValue('5');
			await expect(tab.getByLabel('At most')).toHaveValue('40');
			await expect(tab.getByLabel('Sort by')).toHaveValue('oldest');
		}
	} finally {
		await withoutScripts.close();
	}

	// It changes from there.
	await started(page);
	await page.getByLabel('Has food').uncheck();
	await expect(names(page)).toHaveText([
		'List Test Old Taproom',
		'List Test Old Pub',
		'List Test Young Pub'
	]);
	await expect(page).toHaveURL(
		'/breweries?search=list+test&region=Northeast&min_years=5&max_years=40&sort=oldest'
	);
});

test("the header's link shows every brewery, Back the view before, and changes add no history", async ({
	page,
	sql
}) => {
	await addBreweries(sql, [
		{ name: 'List Test Food', has_food: true },
		{ name: 'List Test Plain' }
	]);
	const count = await openBreweries(sql);
	const breweriesLink = page
		.getByRole('navigation')
		.getByRole('link', { name: 'Breweries', exact: true });
	await page.goto('/');
	await started(page);
	await breweriesLink.click();
	await expect(page).toHaveURL('/breweries');
	await page.getByLabel('Search by name or city').fill('list test');
	await page.getByLabel('Has food').check();
	await expect(page).toHaveURL('/breweries?search=list+test&food=yes');

	await breweriesLink.click();
	await expect(page).toHaveURL('/breweries');
	await expect(page.getByRole('status')).toHaveText(`${count} breweries`);
	await expect(page.getByLabel('Search by name or city')).toHaveValue('');
	await expect(page.getByLabel('Has food')).not.toBeChecked();

	await page.goBack();
	await expect(page).toHaveURL('/breweries?search=list+test&food=yes');
	await expect(names(page)).toHaveText(['List Test Food']);
	await expect(page.getByLabel('Search by name or city')).toHaveValue('list test');
	await expect(page.getByLabel('Has food')).toBeChecked();

	// Each change took the place of the address before it, so Back leaves the page.
	await page.goBack();
	await expect(page).toHaveURL('/');
});

test("the plain address is every brewery by name, and the list ignores what it doesn't know", () => {
	expect(viewQuery(everyBrewery)).toBe('');
	expect(readView(new URLSearchParams())).toEqual(everyBrewery);
	expect(
		readView(new URLSearchParams('region=Atlantis&sort=best&min_years=many&food=1&dogs=true'))
	).toEqual(everyBrewery);

	// A view comes back from its address as it was, spaces and all.
	const view: View = {
		search: 'great lakes ',
		food: true,
		dogs: false,
		kids: true,
		region: 'Northeast',
		minYears: 2,
		maxYears: 10,
		sort: 'newest'
	};
	expect(readView(new URLSearchParams(viewQuery(view)))).toEqual(view);
});

test('how long a brewery has been open is in whole years', () => {
	expect(howLongOpen(0)).toBe('Opened this year');
	expect(howLongOpen(1)).toBe('Open 1 year');
	expect(howLongOpen(12)).toBe('Open 12 years');
});

test.describe('on a phone', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

	test('the page fits the screen, with the breweries in one column', async ({ page, sql }) => {
		await addBreweries(sql, [
			{ name: 'List Test Food', has_food: true, website: 'https://food.example/' },
			{ name: 'List Test Plain' }
		]);
		await page.goto('/breweries');
		await started(page);

		// Nothing is wider than the screen, so the page doesn't scroll sideways.
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

		// The breweries are one under another, each as wide as the page.
		await page.getByLabel('Search by name or city').fill('list test');
		const entries = page.getByRole('article');
		await expect(entries).toHaveCount(2);
		const [first, second] = await Promise.all([entries.nth(0), entries.nth(1)].map(bounds));
		expect(second!.x).toBe(first!.x);
		expect(second!.width).toBe(first!.width);
		expect(second!.y).toBeGreaterThan(first!.y + first!.height);
		expect(first!.x + first!.width).toBeLessThanOrEqual(390);

		// Its filters take a tap.
		await page.getByLabel('Has food').tap();
		await expect(names(page)).toHaveText(['List Test Food']);
	});
});

/** Where something is on the page */
async function bounds(locator: Locator) {
	const box = await locator.boundingBox();
	if (!box) throw new Error(`${locator} isn't on the page`);
	return box;
}
