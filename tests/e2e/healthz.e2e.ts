import { expect, test } from '@playwright/test';

test('/healthz reports that the database is connected', async ({ request }) => {
	const response = await request.get('/healthz');
	expect(response.status()).toBe(200);
	expect(await response.text()).toBe('Database connected');
});
