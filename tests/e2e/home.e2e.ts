import type { Locator, Page } from '@playwright/test';
import { height, position, width } from '#lib/ohio-map.ts';
import { expect, started, test } from './fixtures.ts';

// The home page's map of Ohio (BreweryMap.svelte).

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

test('the map pins each open brewery on Ohio, and no closed brewery or one coming soon', async ({
	page,
	sql
}) => {
	const added = await sql<{ id: number }[]>`
		insert into breweries (name, street, city, county, latitude, longitude, status) values
			('Map Test Open', '1 High St', 'Columbus', 'Franklin', 39.9612, -82.9988, 'open'),
			('Map Test Closed', '2 High St', 'Columbus', 'Franklin', 39.97, -83.01, 'closed'),
			('Map Test Coming Soon', null, 'Columbus', null, null, null, 'coming soon')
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
		const [x, y] = position(39.9612, -82.9988);
		const at = middle(await bounds(pin));
		expect(at.x).toBeCloseTo(box.x + (x / width) * box.width, 0);
		expect(at.y).toBeCloseTo(box.y + (y / height) * box.height, 0);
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
});
