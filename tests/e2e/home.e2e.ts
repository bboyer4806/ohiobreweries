import { createHash } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';
import type postgres from 'postgres';
import { imageUrl, initials } from '#lib/breweries.ts';
import { height, position, width } from '#lib/ohio-map.ts';
import { GROUP_SIZE, PIN_SIZE, groupPins, isPin, type Marker } from '#lib/pin-groups.ts';
import { expect, started, test } from './fixtures.ts';

// The home page's map of Ohio (BreweryMap.svelte), and its breweries' cards. These tests add
// breweries, which admin's list counts, so they share a lock with admin-breweries.e2e.ts. Pins that
// would overlap group, so each test pins its breweries where no other brewery is for miles, and
// finds its markers by where they are: other breweries in the database can make groups of the same
// size as a test's.
test.describe.configure({ lock: 'breweries' });

/** The map, Ohio's land on it, and its zoom buttons */
function parts(page: Page) {
	const map = page.getByRole('group', { name: "Map of Ohio's breweries" });
	return {
		map,
		land: map.locator('.land'),
		zoomIn: map.getByRole('button', { name: 'Zoom in' }),
		zoomOut: map.getByRole('button', { name: 'Zoom out' })
	};
}

/** Where something is on the page */
async function bounds(locator: Locator) {
	const box = await locator.boundingBox();
	if (!box) throw new Error(`${locator} isn't on the page`);
	return box;
}

type Box = Awaited<ReturnType<typeof bounds>>;

function middle({ x, y, width, height }: Box) {
	return { x: x + width / 2, y: y + height / 2 };
}

/** Where Ohio is on the map, from the map's top left corner, so scrolling the page doesn't count */
async function ohioOn(map: Locator, land: Locator): Promise<Box> {
	const [{ x, y }, ohio] = await Promise.all([bounds(map), bounds(land)]);
	return { ...ohio, x: ohio.x - x, y: ohio.y - y };
}

/**
 * How many times wider Ohio is than at the map's widest. Ohio's bounds include its outline, which
 * stays the same width as the map zooms, so this is a few hundredths off.
 */
function zoomOf(ohio: Box, widest: Box): number {
	return ohio.width / widest.width;
}

/** Whether Ohio, where it is on the map, spans the map from edge to edge, but for its margin */
function fills(ohio: Box, map: Box): boolean {
	const margin = 0.1;
	return (
		ohio.x <= margin * map.width &&
		ohio.x + ohio.width >= (1 - margin) * map.width &&
		ohio.y <= margin * map.height &&
		ohio.y + ohio.height >= (1 - margin) * map.height
	);
}

type Point = { x: number; y: number };

/** Where a place in Ohio is on the page, on the map at its widest */
function onMap(map: Box, latitude: number, longitude: number): Point {
	const [x, y] = position(latitude, longitude);
	return { x: map.x + (x / width) * map.width, y: map.y + (y / height) * map.height };
}

/** What a brewery's card shows besides its name and city, which a test may give a brewery */
type Details = Partial<{
	website: string;
	year_opened: number;
	has_food: boolean;
	dog_friendly: boolean;
	kid_friendly: boolean;
	image: Buffer;
	image_type: string;
}>;

/**
 * Adds open breweries straight into the database, and returns their ids. The breweries added
 * together have the same fields.
 */
async function addOpen(
	sql: postgres.Sql,
	city: string,
	county: string,
	breweries: ({ name: string; latitude: number; longitude: number } & Details)[]
): Promise<number[]> {
	const rows = breweries.map((brewery) => ({
		...brewery,
		street: '1 Main St',
		city,
		county,
		status: 'open'
	}));
	const added = await sql<{ id: number }[]>`insert into breweries ${sql(rows)} returning id`;
	return added.map(({ id }) => id);
}

/**
 * The markers centered within `distance` pixels of a point on the page, sorted, each as its name
 * and the text it shows: a pin's name is its brewery's, and a group's says how many breweries it
 * holds, which it shows.
 */
function markersNear(map: Locator, { x, y }: Point, distance: number) {
	return map.locator('.pin, .group').evaluateAll(
		(markers, { x, y, distance }) =>
			markers
				.filter((marker) => {
					const box = marker.getBoundingClientRect();
					return Math.hypot(box.x + box.width / 2 - x, box.y + box.height / 2 - y) <= distance;
				})
				.map((marker): [string, string] => [
					marker.getAttribute('aria-label') ?? '',
					marker.textContent ?? ''
				])
				.sort(([a], [b]) => a.localeCompare(b)),
		{ x, y, distance }
	);
}

/** The group centered at a point on the page */
async function groupAt(map: Locator, { x, y }: Point): Promise<Locator> {
	const groups = map.locator('.group');
	const at = await groups.evaluateAll(
		(groups, { x, y }) =>
			groups.findIndex((group) => {
				const box = group.getBoundingClientRect();
				return Math.hypot(box.x + box.width / 2 - x, box.y + box.height / 2 - y) < 1;
			}),
		{ x, y }
	);
	if (at === -1) throw new Error(`No group at ${x}, ${y}`);
	return groups.nth(at);
}

/** How far a point is from a box, or 0 if it's in it */
function distanceTo({ x, y }: Point, box: Box): number {
	const dx = Math.max(box.x - x, 0, x - box.x - box.width);
	const dy = Math.max(box.y - y, 0, y - box.y - box.height);
	return Math.hypot(dx, dy);
}

/**
 * Checks that a card is next to the pin at a point, without covering it, and fully on the screen:
 * inside the map, which is on the screen, and the window
 */
async function expectNextTo(page: Page, card: Locator, pin: Point, map: Box) {
	const box = await bounds(card);
	// A pin is 1rem, 16 pixels, across. Its card starts just past its edge.
	const gap = distanceTo(pin, box);
	expect(gap, 'from the pin to its card').toBeGreaterThan(8);
	expect(gap, 'from the pin to its card').toBeLessThan(16);
	const window = page.viewportSize()!;
	for (const area of [map, { x: 0, y: 0, ...window }]) {
		expect(box.x).toBeGreaterThanOrEqual(area.x);
		expect(box.y).toBeGreaterThanOrEqual(area.y);
		expect(box.x + box.width).toBeLessThanOrEqual(area.x + area.width);
		expect(box.y + box.height).toBeLessThanOrEqual(area.y + area.height);
	}
}

/** A brewery near each of the map's edges, and its corners, where no brewery is for miles */
const nearEdges = [
	{ name: 'Map Test Northwest', latitude: 41.7, longitude: -84.79 },
	{ name: 'Map Test Northeast', latitude: 41.93, longitude: -80.53 },
	{ name: 'Map Test West', latitude: 40.8, longitude: -84.8 },
	{ name: 'Map Test East', latitude: 39.77, longitude: -80.88 },
	{ name: 'Map Test South', latitude: 38.42, longitude: -82.53 }
];

/**
 * Opens the card of each brewery near the map's edges, with a click or tap on its pin, and checks
 * that it's next to the pin and fully on the screen
 */
async function expectCardsOnScreen(
	page: Page,
	sql: postgres.Sql,
	open: (pin: Point) => Promise<void>
) {
	const ids = await addOpen(sql, 'Edgeton', 'Franklin', nearEdges);
	try {
		await page.goto('/');
		await started(page);
		const { map } = parts(page);
		const box = await bounds(map);
		for (const { name } of nearEdges) {
			const pin = middle(await bounds(map.getByRole('button', { name, exact: true })));
			await open(pin);
			const card = map.getByRole('dialog', { name });
			await expect(card).toBeVisible();
			await expectNextTo(page, card, pin, box);
			await page.keyboard.press('Escape');
			await expect(card).toBeHidden();
		}
	} finally {
		await sql`delete from breweries where id in ${sql(ids)}`;
	}
}

test('the map pins each open brewery on Ohio, and no closed brewery or one coming soon', async ({
	page,
	sql
}) => {
	const added = await sql<{ id: number }[]>`
	insert into breweries (name, street, city, county, latitude, longitude, status) values
		('Map Test Open', '1 Main St', 'Frankfort', 'Ross', 39.45, -83.25, 'open'),
		('Map Test Closed', '2 Main St', 'Frankfort', 'Ross', 39.46, -83.26, 'closed'),
		('Map Test Coming Soon', null, 'Frankfort', null, null, null, 'coming soon')
	returning id
`;
	try {
		await page.goto('/');
		await expect(page).toHaveTitle('Ohio Breweries');
		await expect(page.getByRole('heading', { level: 1, name: 'Ohio Breweries' })).toBeVisible();
		const { map } = parts(page);
		const pin = map.getByRole('button', { name: 'Map Test Open', exact: true });
		await expect(pin).toBeVisible();
		await expect(map.getByRole('button', { name: 'Map Test Closed' })).toHaveCount(0);
		await expect(map.getByRole('button', { name: 'Map Test Coming Soon' })).toHaveCount(0);

		// The pin is at the brewery's map position, and Ohio's land is under it.
		const box = await bounds(map);
		const brewery = onMap(box, 39.45, -83.25);
		const at = middle(await bounds(pin));
		expect(at.x).toBeCloseTo(brewery.x, 0);
		expect(at.y).toBeCloseTo(brewery.y, 0);
		const landUnder = (point: { x: number; y: number }) =>
			page.evaluate(
				({ x, y }) => document.elementFromPoint(x, y)?.classList.contains('land'),
				point
			);
		expect(await landUnder(at)).toBe(true);

		// Zoomed in, around the map's middle, the pin stays at the brewery, and keeps its size.
		await started(page);
		const size = (await bounds(pin)).width;
		await map.getByRole('button', { name: 'Zoom in' }).click();
		const moved = await bounds(map);
		const zoomedAt = middle(await bounds(pin));
		expect(zoomedAt.x - moved.x).toBeCloseTo(2 * (at.x - box.x) - box.width / 2, 0);
		expect(zoomedAt.y - moved.y).toBeCloseTo(2 * (at.y - box.y) - box.height / 2, 0);
		expect((await bounds(pin)).width).toBeCloseTo(size, 0);
		expect(await landUnder(zoomedAt)).toBe(true);
	} finally {
		await sql`delete from breweries where id in ${sql(added.map(({ id }) => id))}`;
	}
});

test('the map zooms and pans, but never away from Ohio', async ({ page }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto('/');
	await started(page);
	const { map, land, zoomIn, zoomOut } = parts(page);
	const box = await bounds(map);
	const widest = await ohioOn(map, land);
	/** Drags the map from its middle */
	async function drag(dx: number, dy: number) {
		const { x, y } = middle(await bounds(map));
		await page.mouse.move(x, y);
		await page.mouse.down();
		await page.mouse.move(x + dx, y + dy, { steps: 4 });
		await page.mouse.up();
	}

	// At its widest, the map shows all of Ohio, and zooms out and pans no further.
	expect(fills(widest, box)).toBe(true);
	await expect(zoomOut).toBeDisabled();
	await drag(200, 100);
	expect(await ohioOn(map, land)).toEqual(widest);

	// Zooming in doubles Ohio's size, around the map's middle.
	await zoomIn.click();
	await expect(zoomOut).toBeEnabled();
	const zoomed = await ohioOn(map, land);
	expect(zoomOf(zoomed, widest)).toBeCloseTo(2, 1);
	const fromMiddle = (ohio: Box) => middle(ohio).x - box.width / 2;
	expect(fromMiddle(zoomed)).toBeCloseTo(2 * fromMiddle(widest), 0);

	// Dragging pans the map, but however far it goes, Ohio still fills the map.
	await drag(50, 30);
	const panned = await ohioOn(map, land);
	expect(panned.x - zoomed.x).toBeCloseTo(50, 0);
	expect(panned.y - zoomed.y).toBeCloseTo(30, 0);
	const far: [number, number][] = [
		[3000, 0],
		[-3000, 0],
		[0, 3000],
		[0, -3000]
	];
	for (const [dx, dy] of far) {
		await drag(dx, dy);
		expect(fills(await ohioOn(map, land), box), `dragged ${dx}, ${dy}`).toBe(true);
	}

	// The mouse wheel zooms in too.
	const { x, y } = middle(await bounds(map));
	await page.mouse.move(x, y);
	await page.mouse.wheel(0, -300);
	await expect.poll(async () => (await ohioOn(map, land)).width).toBeGreaterThan(zoomed.width);

	// It zooms in only so far, and zooms back out to all of Ohio.
	while (await zoomIn.isEnabled()) await zoomIn.click();
	while (await zoomOut.isEnabled()) await zoomOut.click();
	expect(await ohioOn(map, land)).toEqual(widest);
});

test('pins that would overlap group, zooming in splits them, and a click zooms in on one', async ({
	page,
	sql
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	// Two breweries 1.5 km apart, near Danville, and a third 8 km south of them.
	const breweries = [
		{ name: 'Map Test Danville A', latitude: 40.4, longitude: -82.3 },
		{ name: 'Map Test Danville B', latitude: 40.4, longitude: -82.2823 },
		{ name: 'Map Test Danville C', latitude: 40.328, longitude: -82.291 }
	];
	const ids = await addOpen(sql, 'Danville', 'Knox', breweries);
	try {
		await page.goto('/');
		await started(page);
		const { map, land, zoomIn, zoomOut } = parts(page);
		const box = await bounds(map);
		const widest = await ohioOn(map, land);
		const center = middle(box);
		const pins = breweries.map(({ name }) => map.getByRole('button', { name, exact: true }));
		const twoAndC = [
			['2 breweries', '2'],
			['Map Test Danville C', '']
		];

		// At Ohio's widest, the three pins would overlap, so they're one group in their middle,
		// which shows how many breweries it holds.
		const spots = breweries.map(({ latitude, longitude }) => onMap(box, latitude, longitude));
		const group = {
			x: (spots[0]!.x + spots[1]!.x + spots[2]!.x) / 3,
			y: (spots[0]!.y + spots[1]!.y + spots[2]!.y) / 3
		};
		await expect.poll(() => markersNear(map, group, 1)).toEqual([['3 breweries', '3']]);
		for (const pin of pins) await expect(pin).toHaveCount(0);

		// Clicking the group zooms in on it, to the map's middle, at least twice as far, which
		// splits it into a group of the two near each other, and the third's pin. A click still
		// counts if the mouse moves a pixel or two, as a hand's often does.
		await page.mouse.move(group.x, group.y);
		await page.mouse.down();
		await page.mouse.move(group.x + 2, group.y + 1);
		await page.mouse.up();
		await expect.poll(() => markersNear(map, center, 40)).toEqual(twoAndC);
		expect(zoomOf(await ohioOn(map, land), widest)).toBeGreaterThan(1.95);

		// Zooming in twice more, around the map's middle, splits the two into single pins.
		await zoomIn.click();
		await zoomIn.click();
		await expect
			.poll(() => markersNear(map, center, 120))
			.toEqual(breweries.map(({ name }) => [name, '']));

		// Zooming back out to all of Ohio groups them again.
		while (await zoomOut.isEnabled()) await zoomOut.click();
		await expect.poll(() => markersNear(map, group, 1)).toEqual([['3 breweries', '3']]);

		// The keyboard reaches the group too: its button zooms in on it.
		await (await groupAt(map, group)).press('Enter');
		await expect.poll(() => markersNear(map, center, 40)).toEqual(twoAndC);
	} finally {
		await sql`delete from breweries where id in ${sql(ids)}`;
	}
});

test("hovering a pin opens its card, and clicking keeps it open until it's closed", async ({
	page,
	sql
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	// A screenshot of the blank page is the brewery's image.
	const image = await page.screenshot({ type: 'jpeg' });
	const ids = await addOpen(sql, 'Frankfort', 'Ross', [
		{
			name: 'Map Test Card',
			latitude: 39.45,
			longitude: -83.25,
			website: 'https://card.example/',
			year_opened: new Date().getFullYear() - 12,
			has_food: true,
			dog_friendly: true,
			kid_friendly: false,
			image,
			image_type: 'image/jpeg'
		}
	]);
	try {
		await page.goto('/');
		await started(page);
		const { map } = parts(page);
		const box = await bounds(map);
		const pin = map.getByRole('button', { name: 'Map Test Card', exact: true });
		const at = middle(await bounds(pin));
		const card = map.getByRole('dialog', { name: 'Map Test Card' });
		await expect(card).toHaveCount(0);

		// Hovering the pin opens its card, next to it.
		await page.mouse.move(at.x, at.y);
		await expect(card).toBeVisible();
		await expectNextTo(page, card, at, box);

		// The card shows the brewery's image, name and city, how long it's been open, and what it
		// offers: food and dogs, but not kids.
		const photo = card.locator('img');
		const hash = createHash('md5').update(image).digest('hex');
		await expect(photo).toHaveAttribute('src', imageUrl(ids[0]!, hash));
		await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1440);
		await expect(card.getByRole('heading', { name: 'Map Test Card' })).toBeVisible();
		await expect(card).toContainText('Frankfort');
		await expect(card).toContainText('Open 12 years');
		await expect(card.getByRole('img', { name: 'Has food' })).toBeVisible();
		await expect(card.getByRole('img', { name: 'Dog friendly' })).toBeVisible();
		await expect(card.getByRole('img', { name: 'Kid friendly' })).toHaveCount(0);

		// It links to the brewery's website, and to directions in Google Maps, each in a new tab.
		const website = card.getByRole('link', { name: 'Website' });
		await expect(website).toHaveAttribute('href', 'https://card.example/');
		await expect(website).toHaveAttribute('target', '_blank');
		const directions = card.getByRole('link', { name: 'Directions' });
		await expect(directions).toHaveAttribute('target', '_blank');
		const to = new URL((await directions.getAttribute('href')) ?? '');
		expect(to.origin + to.pathname).toBe('https://www.google.com/maps/dir/');
		expect(to.searchParams.get('api')).toBe('1');
		expect(to.searchParams.get('destination')).toBe('Map Test Card, 1 Main St, Frankfort, OH');

		// The mouse can move from the pin onto the card, to its links, even to one off to the side,
		// which it reaches past the pin's side. Moving it away from both closes the card.
		const link = middle(await bounds(directions));
		await page.mouse.move(link.x, link.y, { steps: 10 });
		await expect(card).toBeVisible();
		await page.mouse.move(at.x - 200, at.y + 100, { steps: 10 });
		await expect(card).toBeHidden();

		// Clicking the pin keeps its card open once the mouse moves away, until it's closed.
		await page.mouse.click(at.x, at.y);
		await page.mouse.move(at.x - 200, at.y + 100, { steps: 10 });
		await expect(card).toBeVisible();
		await card.getByRole('button', { name: 'Close' }).click();
		await expect(card).toBeHidden();

		// A click elsewhere on the map closes it too, and so does Escape.
		await page.mouse.click(at.x, at.y);
		await expect(card).toBeVisible();
		await page.mouse.click(at.x - 40, at.y);
		await expect(card).toBeHidden();
		await page.mouse.click(at.x, at.y);
		await expect(card).toBeVisible();
		await page.keyboard.press('Escape');
		await expect(card).toBeHidden();
	} finally {
		await sql`delete from breweries where id in ${sql(ids)}`;
	}
});

test("the keyboard opens a pin's card, even off the map, and Escape gives the focus back", async ({
	page,
	sql
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	const ids = await addOpen(sql, 'Frankfort', 'Ross', [
		{ name: 'Map Test Keys', latitude: 39.45, longitude: -83.25 }
	]);
	try {
		await page.goto('/');
		await started(page);
		const { map, land, zoomIn } = parts(page);
		const box = await bounds(map);

		// Zoomed in all the way, around the map's middle, the pin is off the map. Its button takes
		// the focus without moving the map.
		while (await zoomIn.isEnabled()) await zoomIn.click();
		const zoomed = await ohioOn(map, land);
		const pin = map.getByRole('button', { name: 'Map Test Keys', exact: true });
		await pin.focus();
		expect(await ohioOn(map, land)).toEqual(zoomed);

		// Enter moves the map to the pin, and opens its card, which takes the focus.
		await page.keyboard.press('Enter');
		const card = map.getByRole('dialog', { name: 'Map Test Keys' });
		await expect(card).toBeFocused();
		await expectNextTo(page, card, middle(await bounds(pin)), box);
		await page.keyboard.press('Tab');
		await expect(card.getByRole('button', { name: 'Close' })).toBeFocused();

		// Escape closes it, and gives the focus back to the pin.
		await page.keyboard.press('Escape');
		await expect(card).toBeHidden();
		await expect(pin).toBeFocused();
	} finally {
		await sql`delete from breweries where id in ${sql(ids)}`;
	}
});

test('a group that no zoom splits opens a card listing its breweries', async ({ page, sql }) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	// Two breweries at one address, near McArthur.
	const breweries = [
		{ name: 'Map Test McArthur B', latitude: 39.25, longitude: -82.5 },
		{ name: 'Map Test McArthur A', latitude: 39.25, longitude: -82.5 }
	];
	const ids = await addOpen(sql, 'McArthur', 'Vinton', breweries);
	try {
		await page.goto('/');
		await started(page);
		const { map, land, zoomOut } = parts(page);
		const box = await bounds(map);
		const widest = await ohioOn(map, land);
		const spot = onMap(box, 39.25, -82.5);
		await expect.poll(() => markersNear(map, spot, 1)).toEqual([['2 breweries', '2']]);

		// Clicking it opens a card listing both, by name, rather than zooming in, as no zoom would
		// split them.
		await page.mouse.click(spot.x, spot.y);
		const card = map.getByRole('dialog', { name: '2 breweries' });
		await expect(card).toBeVisible();
		await expect(card.getByRole('heading')).toHaveText([
			'Map Test McArthur A',
			'Map Test McArthur B'
		]);
		await expect(card.getByRole('link', { name: 'Directions' })).toHaveCount(2);
		expect(await ohioOn(map, land)).toEqual(widest);
		await expect(zoomOut).toBeDisabled();

		// The keyboard opens it too, from the group's button.
		await page.keyboard.press('Escape');
		await expect(card).toBeHidden();
		await (await groupAt(map, spot)).press('Enter');
		await expect(card).toBeFocused();
	} finally {
		await sql`delete from breweries where id in ${sql(ids)}`;
	}
});

test("a card stays next to its pin and on the screen, even near the map's edges", async ({
	page,
	sql
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	await expectCardsOnScreen(page, sql, (pin) => page.mouse.click(pin.x, pin.y));
});

test("a brewery without an image shows its initials in the image's place", async ({
	page,
	sql
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	// Two breweries at one address, near Frankfort, so one card lists both: one with an image, a
	// screenshot of the blank page, and one without.
	const image = await page.screenshot({ type: 'jpeg' });
	const added = await sql<{ id: number }[]>`
		insert into breweries
			(name, street, city, county, latitude, longitude, status, image, image_type)
		values
			('Map Test Pictured', '1 Main St', 'Frankfort', 'Ross', 39.45, -83.25, 'open', ${image},
				'image/jpeg'),
			('Map Test Unpictured', '1 Main St', 'Frankfort', 'Ross', 39.45, -83.25, 'open', null, null)
		returning id
	`;
	try {
		await page.goto('/');
		await started(page);
		const { map } = parts(page);
		const spot = onMap(await bounds(map), 39.45, -83.25);
		await expect.poll(() => markersNear(map, spot, 1)).toEqual([['2 breweries', '2']]);
		await page.mouse.click(spot.x, spot.y);
		const card = map.getByRole('dialog', { name: '2 breweries' });
		const brewery = (name: string) =>
			card.locator('article').filter({ has: page.getByRole('heading', { name, exact: true }) });
		const pictured = brewery('Map Test Pictured');
		const unpictured = brewery('Map Test Unpictured');

		// One shows its image, and the other its initials, in a 5rem square, in the same place, so
		// their names line up.
		const photoSpace = pictured.locator('.image');
		const photo = photoSpace.locator('img');
		await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1440);
		const initialsSpace = unpictured.locator('.image');
		await expect(initialsSpace).toHaveText('MT');
		await expect(initialsSpace.locator('img')).toHaveCount(0);
		const photoBox = await bounds(photoSpace);
		expect(photoBox).toMatchObject({ width: 80, height: 80 });
		expect(await bounds(photo)).toEqual(photoBox);
		expect(await bounds(initialsSpace)).toMatchObject({ x: photoBox.x, width: 80, height: 80 });
		const names = await Promise.all(
			[pictured, unpictured].map((article) => bounds(article.getByRole('heading')))
		);
		expect(names[1]!.x).toBe(names[0]!.x);
	} finally {
		await sql`delete from breweries where id in ${sql(added.map(({ id }) => id))}`;
	}
});

test('an image that fails to load gives way to the initials, and nothing moves', async ({
	page,
	sql
}) => {
	await page.setViewportSize({ width: 1440, height: 900 });
	// A real image, a screenshot of the blank page, so only failing its request keeps it from
	// showing.
	const image = await page.screenshot({ type: 'jpeg' });
	const ids = await addOpen(sql, 'Frankfort', 'Ross', [
		{ name: 'Map Test Broken', latitude: 39.45, longitude: -83.25, image, image_type: 'image/jpeg' }
	]);
	// The image's request waits until the test fails it.
	const { promise: failing, resolve: fail } = Promise.withResolvers<void>();
	await page.route(
		(url) => url.pathname === `/breweries/${ids[0]}/image`,
		async (route) => {
			await failing;
			await route.abort();
		}
	);
	try {
		await page.goto('/');
		await started(page);
		const { map } = parts(page);
		const pin = map.getByRole('button', { name: 'Map Test Broken', exact: true });
		const at = middle(await bounds(pin));
		await page.mouse.click(at.x, at.y);
		const card = map.getByRole('dialog', { name: 'Map Test Broken' });
		const space = card.locator('.image');
		const name = card.getByRole('heading', { name: 'Map Test Broken' });

		// While the image loads, its 5rem square is empty.
		await expect(space.locator('img')).toHaveCount(1);
		await expect(space).toHaveText('');
		const where = async () => ({
			card: await bounds(card),
			space: await bounds(space),
			name: await bounds(name)
		});
		const loading = await where();
		expect(loading.space).toMatchObject({ width: 80, height: 80 });

		// Once the image fails, the brewery's initials take its place, and nothing moves.
		fail();
		await expect(space).toHaveText('MT');
		await expect(space.locator('img')).toHaveCount(0);
		expect(await where()).toEqual(loading);
	} finally {
		fail();
		await sql`delete from breweries where id in ${sql(ids)}`;
	}
});

test("a brewery's initials are the first letters of its name's first two words", () => {
	expect(initials('Great Lakes Brewing Company')).toBe('GL');
	expect(initials('Rhinegeist')).toBe('R');
	expect(initials("fat head's brewery")).toBe('FH');
	// A leading "The" doesn't count, nor does a word without a letter or digit.
	expect(initials('The Brew Kettle')).toBe('BK');
	expect(initials('Bell & Barrel Brewing')).toBe('BB');
	// A word's first letter or digit counts, past any punctuation, accent and all.
	expect(initials('1487 Brewery')).toBe('1B');
	expect(initials('"Lucky" Strike Ales')).toBe('LS');
	expect(initials('Énergie Brasserie')).toBe('ÉB');
});

test('no two markers overlap at any zoom, and each brewery is in one of them', () => {
	// 300 breweries around 10 cities, placed by a fixed sequence of random numbers.
	let seed = 1;
	const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
	const cities = Array.from({ length: 10 }, () => [random() * width, random() * height] as const);
	const pins = Array.from({ length: 300 }, (_, id) => {
		const [x, y] = cities[id % cities.length]!;
		const distance = 80 * random() ** 2;
		const angle = 2 * Math.PI * random();
		return {
			id,
			name: `Brewery ${id}`,
			x: x + distance * Math.cos(angle),
			y: y + distance * Math.sin(angle)
		};
	});

	// On a map 20rem wide at its widest, as on a phone.
	const remPerUnit = 20 / width;
	const levels = groupPins(pins, 16, remPerUnit);
	expect(levels.map(({ zoom }) => zoom)).toEqual(
		Array.from({ length: 17 }, (_, step) => 2 ** (step / 4))
	);
	const size = (marker: Marker) => (isPin(marker) ? PIN_SIZE : GROUP_SIZE);
	let shown = 0;
	for (const { zoom, markers } of levels) {
		const held = markers.flatMap((marker) => (isPin(marker) ? [marker] : marker.pins));
		expect(held.map(({ id }) => id).sort((a, b) => a - b)).toEqual(pins.map(({ id }) => id));
		const overlapping = markers.flatMap((a, i) =>
			markers
				.slice(i + 1)
				.filter(
					(b) =>
						Math.hypot(a.x - b.x, a.y - b.y) * zoom * remPerUnit < (size(a) + size(b)) / 2 - 1e-9
				)
		);
		expect(overlapping, `at zoom ${zoom}`).toEqual([]);

		// Zooming in only ever splits groups, at a zoom closer in.
		expect(markers.length).toBeGreaterThanOrEqual(shown);
		shown = markers.length;
		for (const marker of markers) if (!isPin(marker)) expect(marker.splitsAt).toBeGreaterThan(zoom);
	}
	// At Ohio's widest, the cities' breweries are in groups.
	expect(levels[0]!.markers.length).toBeLessThan(pins.length / 3);
});

test.describe('on a phone', () => {
	test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

	test('the map fits the screen, and pinching zooms it and a finger pans it', async ({ page }) => {
		await page.goto('/');
		await started(page);
		const { map, land, zoomIn, zoomOut } = parts(page);
		const box = await bounds(map);
		const widest = await ohioOn(map, land);

		// All of Ohio shows at once, without scrolling the page sideways.
		expect(box.x).toBeGreaterThanOrEqual(0);
		expect(box.x + box.width).toBeLessThanOrEqual(390);
		expect(box.y + box.height).toBeLessThanOrEqual(844);
		expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
		expect(fills(widest, box)).toBe(true);

		// Touches as the phone's screen sends them, two fingers at a time.
		const cdp = await page.context().newCDPSession(page);
		async function touch(
			type: 'touchStart' | 'touchMove' | 'touchEnd',
			...fingers: { x: number; y: number }[]
		) {
			const touchPoints = fingers.map((finger, id) => ({ ...finger, id }));
			await cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
		}
		const { x, y } = middle(box);

		// At its widest, pinching two fingers together zooms out no further.
		await touch('touchStart', { x: x - 90, y }, { x: x + 90, y });
		await touch('touchMove', { x: x - 30, y }, { x: x + 30, y });
		await touch('touchEnd');
		expect(await ohioOn(map, land)).toEqual(widest);

		// Spreading two fingers to three times as far apart zooms Ohio to three times the size.
		await touch('touchStart', { x: x - 30, y }, { x: x + 30, y });
		await touch('touchMove', { x: x - 90, y }, { x: x + 90, y });
		await touch('touchEnd');
		const pinched = await ohioOn(map, land);
		expect(zoomOf(pinched, widest)).toBeCloseTo(3, 1);

		// One finger pans it.
		await touch('touchStart', { x, y });
		await touch('touchMove', { x: x + 40, y: y + 20 });
		await touch('touchEnd');
		const panned = await ohioOn(map, land);
		expect(panned.x - pinched.x).toBeCloseTo(40, 0);
		expect(panned.y - pinched.y).toBeCloseTo(20, 0);

		// The buttons zoom it too.
		await zoomOut.tap();
		expect(zoomOf(await ohioOn(map, land), widest)).toBeCloseTo(1.5, 1);
		await zoomIn.tap();
		expect(zoomOf(await ohioOn(map, land), widest)).toBeCloseTo(3, 1);
	});

	test('tapping a group zooms in on it', async ({ page, sql }) => {
		// Two breweries 2 km apart, near McConnelsville.
		const breweries = [
			{ name: 'Map Test McConnelsville A', latitude: 39.65, longitude: -81.75 },
			{ name: 'Map Test McConnelsville B', latitude: 39.65, longitude: -81.7267 }
		];
		const ids = await addOpen(sql, 'McConnelsville', 'Morgan', breweries);
		try {
			await page.goto('/');
			await started(page);
			const { map, land } = parts(page);
			const box = await bounds(map);
			const widest = await ohioOn(map, land);
			const [a, b] = breweries.map(({ latitude, longitude }) => onMap(box, latitude, longitude));
			const group = { x: (a!.x + b!.x) / 2, y: (a!.y + b!.y) / 2 };
			await expect.poll(() => markersNear(map, group, 1)).toEqual([['2 breweries', '2']]);

			// Tapping it zooms in on it, to the map's middle, as far as it takes to split it.
			await page.touchscreen.tap(group.x, group.y);
			await expect
				.poll(() => markersNear(map, middle(box), 40))
				.toEqual(breweries.map(({ name }) => [name, '']));
			expect(zoomOf(await ohioOn(map, land), widest)).toBeGreaterThan(2);
		} finally {
			await sql`delete from breweries where id in ${sql(ids)}`;
		}
	});

	test('tapping a pin opens its card, and tapping elsewhere closes it', async ({ page, sql }) => {
		// At Ohio's southern tip.
		const ids = await addOpen(sql, 'Burlington', 'Lawrence', [
			{ name: 'Map Test Tap', latitude: 38.42, longitude: -82.53 }
		]);
		try {
			await page.goto('/');
			await started(page);
			const { map } = parts(page);
			const box = await bounds(map);
			const pin = middle(await bounds(map.getByRole('button', { name: 'Map Test Tap' })));
			const card = map.getByRole('dialog', { name: 'Map Test Tap' });

			await page.touchscreen.tap(pin.x, pin.y);
			await expect(card).toBeVisible();
			await expectNextTo(page, card, pin, box);

			// Tapping elsewhere on the map closes it, and so does tapping elsewhere on the page.
			await page.touchscreen.tap(pin.x + 40, pin.y);
			await expect(card).toBeHidden();
			await page.touchscreen.tap(pin.x, pin.y);
			await expect(card).toBeVisible();
			await page.getByRole('heading', { level: 1 }).tap();
			await expect(card).toBeHidden();
		} finally {
			await sql`delete from breweries where id in ${sql(ids)}`;
		}
	});

	test("a card stays next to its pin and on the screen, even near the map's edges", async ({
		page,
		sql
	}) => {
		await expectCardsOnScreen(page, sql, (pin) => page.touchscreen.tap(pin.x, pin.y));
	});
});
