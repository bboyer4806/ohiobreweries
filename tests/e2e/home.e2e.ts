import type { Locator, Page } from '@playwright/test';
import type postgres from 'postgres';
import { height, position, width } from '#lib/ohio-map.ts';
import { GROUP_SIZE, PIN_SIZE, groupPins, isPin, type Marker } from '#lib/pin-groups.ts';
import { expect, started, test } from './fixtures.ts';

// The home page's map of Ohio (BreweryMap.svelte). These tests add breweries, which admin's list
// counts, so they share a lock with admin-breweries.e2e.ts. Pins that would overlap group, so each
// test pins its breweries where no other brewery is for miles, and finds its markers by where they
// are: other breweries in the database can make groups of the same size as a test's.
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

/** Adds open breweries straight into the database, and returns their ids */
async function addOpen(
	sql: postgres.Sql,
	city: string,
	county: string,
	breweries: { name: string; latitude: number; longitude: number }[]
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
		const pin = map.getByRole('img', { name: 'Map Test Open', exact: true });
		await expect(pin).toBeVisible();
		await expect(map.getByRole('img', { name: 'Map Test Closed' })).toHaveCount(0);
		await expect(map.getByRole('img', { name: 'Map Test Coming Soon' })).toHaveCount(0);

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
		const pins = breweries.map(({ name }) => map.getByRole('img', { name, exact: true }));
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
		const breweries = markers.map((marker) => (isPin(marker) ? 1 : marker.breweries));
		expect(breweries.reduce((total, held) => total + held, 0)).toBe(pins.length);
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
});
