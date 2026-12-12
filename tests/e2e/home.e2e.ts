import { expect, test } from '@playwright/test';

test('the home page shows the placeholder', async ({ page }) => {
	const response = await page.goto('/');
	expect(response?.status()).toBe(200);
	await expect(page).toHaveTitle('Ohio Breweries');
	await expect(page.getByRole('heading', { level: 1, name: 'Ohio Breweries' })).toBeVisible();
	await expect(page.getByText('Coming soon')).toBeVisible();
});
