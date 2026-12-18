import { expect, test } from '@playwright/test';

// The header's links and the pages they go to.
const links = [
	{ name: 'Home', path: '/' },
	{ name: 'Breweries', path: '/breweries' },
	{ name: 'Blog', path: '/blog' },
	{ name: 'Contact', path: '/contact' }
];

test("every page's header links to the site's pages and highlights the current one", async ({
	page
}) => {
	for (const current of links) {
		await page.goto(current.path);
		const nav = page.getByRole('navigation');
		for (const { name, path } of links) {
			const link = nav.getByRole('link', { name, exact: true });
			await expect(link).toBeVisible();
			await expect(link).toHaveAttribute('href', path);
		}
		await expect(nav.locator('[aria-current="page"]')).toHaveText(current.name);
		await expect(page.getByRole('button', { name: 'Menu' })).toBeHidden();
	}
});

test("a page that isn't found has the header too, with no link highlighted", async ({ page }) => {
	const response = await page.goto('/no-such-page');
	expect(response?.status()).toBe(404);
	const nav = page.getByRole('navigation');
	for (const { name, path } of links) {
		await expect(nav.getByRole('link', { name, exact: true })).toHaveAttribute('href', path);
	}
	await expect(nav.locator('[aria-current="page"]')).toHaveCount(0);
});

test('at phone width the links collapse into a menu', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await page.goto('/contact');
	// The Menu button works once the app has started. SvelteKit adds its route announcer then.
	await expect(page.locator('#svelte-announcer')).toBeAttached();

	const menu = page.getByRole('button', { name: 'Menu' });
	const home = page.getByRole('link', { name: 'Home', exact: true });
	await expect(menu).toHaveAttribute('aria-expanded', 'false');
	await expect(home).toBeHidden();

	await menu.click();
	await expect(menu).toHaveAttribute('aria-expanded', 'true');
	await expect(home).toBeVisible();

	// Going to a page closes the menu.
	await home.click();
	await expect(page).toHaveURL('/');
	await expect(menu).toHaveAttribute('aria-expanded', 'false');
	await expect(home).toBeHidden();
});

test("the site's fonts load", async ({ page }) => {
	await page.goto('/');
	// A font the Content Security Policy blocked would report "error" instead of "loaded".
	const loadedFonts = () =>
		page.evaluate(() =>
			[...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family)
		);
	await expect
		.poll(async () => [...new Set(await loadedFonts())].sort())
		.toEqual(['Fraunces Variable', 'Source Sans 3 Variable']);
});
