import type { Page } from '@playwright/test';
import type postgres from 'postgres';
import { expect, signIn, started, test, todayInOhio } from './fixtures.ts';

// Admin's blog pages, signed in. Signing out ends every sign-in, so these tests share
// admin.e2e.ts's lock, and the blog lists the posts they publish, so they share blog.e2e.ts's too.
// Each deletes the sign-ins and the posts it leaves, whose titles start "Admin Test". The form's
// every check is tested in posts.e2e.ts.
test.describe.configure({ lock: ['admin_sessions', 'posts'] });
test.afterEach(async ({ sql }) => {
	await sql`delete from admin_sessions`;
	await sql`delete from posts where title like 'Admin Test %'`;
});

/** Adds a post straight into the database, a draft but for `fields`, and returns its id */
async function addPost(sql: postgres.Sql, fields: Record<string, unknown> = {}): Promise<number> {
	const post = { title: 'Admin Test Post', body: 'Hello.', status: 'draft', ...fields };
	const [{ id }] = await sql<[{ id: number }]>`insert into posts ${sql(post)} returning id`;
	return id;
}

/** Saves the post's form, and waits for the page to show what the server said */
async function save(page: Page) {
	const response = page.waitForResponse((response) => response.request().method() === 'POST');
	await page.getByRole('button', { name: 'Save' }).click();
	await response;
	await expect(page.getByRole('button', { name: 'Save' })).toBeEnabled();
}

test('signed out, the blog pages go to the login page, and posting changes nothing', async ({
	page,
	sql
}) => {
	const id = await addPost(sql, { cover: Buffer.from('a cover'), cover_type: 'image/jpeg' });
	for (const path of [
		'/admin/blog',
		'/admin/blog/new',
		`/admin/blog/${id}`,
		`/admin/blog/${id}/preview`,
		`/admin/blog/${id}/cover`
	]) {
		await page.goto(path);
		await expect(page).toHaveURL('/admin/login');
	}
	// Posting the forms as a browser does without JavaScript.
	const headers = { origin: new URL(page.url()).origin, accept: 'text/html' };
	const published = { body: 'Hello.', status: 'published', published_on: '' };
	for (const [path, form] of [
		['/admin/blog/new', { ...published, title: 'Admin Test Intruder' }],
		[`/admin/blog/${id}`, { ...published, title: 'Admin Test Renamed' }],
		[`/admin/blog/${id}/delete`, {}]
	] as const) {
		const response = await page.request.post(path, { headers, form, maxRedirects: 0 });
		expect(response.status()).toBe(303);
		expect(response.headers().location).toBe('/admin/login');
	}
	expect(await sql`select title, status from posts where title like 'Admin Test %'`).toEqual([
		{ title: 'Admin Test Post', status: 'draft' }
	]);
});

test('a post is written as a draft, previewed, published and edited', async ({ page, sql }) => {
	await signIn(page.context());
	await page.goto('/admin');
	await page.getByRole('main').getByRole('link', { name: 'Blog posts' }).click();
	await expect(page).toHaveURL('/admin/blog');
	await expect(page).toHaveTitle('Blog posts | Admin | Ohio Breweries');
	await page.getByRole('link', { name: 'Write a post' }).click();
	await expect(page).toHaveURL('/admin/blog/new');
	await expect(page).toHaveTitle('Write a post | Admin | Ohio Breweries');
	await started(page);

	// A new post is a draft.
	await expect(page.getByLabel('Status')).toHaveValue('draft');
	const body = [
		'## Where to start',
		'',
		'Begin at **Columbus**, then [head north](https://example.com/north).',
		'',
		'<b>Not bold</b>'
	].join('\n');
	await page.getByLabel('Title').fill('Admin Test Hop Trail');
	await page.getByLabel('Body').fill(body);
	await page.getByRole('button', { name: 'Add post' }).click();
	await expect(page).toHaveURL(/\/admin\/blog\/\d+$/);
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Admin Test Hop Trail');
	const id = Number(new URL(page.url()).pathname.split('/').pop());
	const row = () => sql`
		select title, body, status, published_on::text as published_on from posts where id = ${id}
	`;
	const draft = { title: 'Admin Test Hop Trail', body, status: 'draft', published_on: null };
	expect(await row()).toEqual([draft]);

	// The preview shows the draft as the blog will, its Markdown as HTML.
	await page.getByRole('link', { name: 'Preview' }).click();
	await expect(page).toHaveURL(`/admin/blog/${id}/preview`);
	await expect(page).toHaveTitle('Preview: Admin Test Hop Trail | Admin | Ohio Breweries');
	await expect(page.getByText('A preview of this draft, which only you can see.')).toBeVisible();
	const post = page.getByRole('article');
	await expect(post.getByRole('heading', { level: 1 })).toHaveText('Admin Test Hop Trail');
	await expect(post.getByRole('heading', { level: 2 })).toHaveText('Where to start');
	await expect(post.locator('strong')).toHaveText('Columbus');
	await expect(post.getByRole('link', { name: 'head north' })).toHaveAttribute(
		'href',
		'https://example.com/north'
	);
	await expect(post.getByText('<b>Not bold</b>')).toBeVisible();
	await expect(post.locator('time')).toHaveCount(0);

	// Published without a date, it gets today's, in Ohio.
	await page.getByRole('link', { name: 'Admin Test Hop Trail' }).click();
	await expect(page).toHaveURL(`/admin/blog/${id}`);
	await page.getByLabel('Status').selectOption('Published');
	await save(page);
	await expect(page.getByRole('status')).toHaveText('Saved.');
	const today = await todayInOhio(sql);
	await expect(page.getByLabel('Publish date')).toHaveValue(today);
	expect(await row()).toEqual([{ ...draft, status: 'published', published_on: today }]);

	// Edited, it stays published, and the preview shows its new title and date.
	await page.getByLabel('Title').fill('Admin Test Hop Trail, Revised');
	await page.getByLabel('Publish date').fill('2026-11-02');
	await save(page);
	await expect(page.getByRole('status')).toHaveText('Saved.');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Admin Test Hop Trail, Revised');
	const published = {
		...draft,
		title: 'Admin Test Hop Trail, Revised',
		status: 'published',
		published_on: '2026-11-02'
	};
	expect(await row()).toEqual([published]);
	await page.getByRole('link', { name: 'Preview' }).click();
	await expect(page.getByText('A preview of this post, which is on the blog.')).toBeVisible();
	await expect(post.getByRole('heading', { level: 1 })).toHaveText('Admin Test Hop Trail, Revised');
	await expect(post.locator('time')).toHaveText('November 2, 2026');
	await expect(post.locator('time')).toHaveAttribute('datetime', '2026-11-02');

	// A form that can't be saved says why, keeps what was entered, and changes nothing.
	await page.getByRole('link', { name: 'Admin Test Hop Trail, Revised' }).click();
	await page.getByLabel('Body').fill('');
	await save(page);
	await expect(page.getByRole('alert')).toHaveText('Write its body before publishing it.');
	await expect(page.getByLabel('Body')).toHaveValue('');
	await expect(page.getByLabel('Status')).toHaveValue('published');
	expect(await row()).toEqual([published]);

	// Back to a draft, it keeps its date for when it's published again.
	await page.getByLabel('Status').selectOption('Draft');
	await page.getByLabel('Body').fill(body);
	await save(page);
	await expect(page.getByRole('status')).toHaveText('Saved.');
	expect(await row()).toEqual([{ ...published, status: 'draft' }]);
	await page.reload();
	await expect(page.getByLabel('Status')).toHaveValue('draft');
	await expect(page.getByLabel('Publish date')).toHaveValue('2026-11-02');
	await expect(page.getByLabel('Body')).toHaveValue(body);
});

test('admin lists every post, newest first, with its status and date', async ({ page, sql }) => {
	const published = { body: 'Hello.', status: 'published' };
	await sql`
		insert into posts ${sql([
			{ ...published, title: 'Admin Test Older', published_on: '2026-10-01' },
			{ ...published, title: 'Admin Test Newer', published_on: '2026-11-01' },
			{ title: 'Admin Test Idea', body: '', status: 'draft', published_on: null },
			{ ...published, title: 'Admin Test Unpublished', status: 'draft', published_on: '2026-10-15' }
		])}
	`;
	await signIn(page.context());
	await page.goto('/admin/blog');

	// Drafts with no date yet come first. Any other posts in the database fall among them by date.
	const rows = page.getByRole('row').filter({ hasText: 'Admin Test' });
	await expect(rows).toHaveCount(4);
	await expect(rows.nth(0).getByRole('cell')).toHaveText(['Admin Test Idea', 'Draft', '']);
	await expect(rows.nth(1).getByRole('cell')).toHaveText([
		'Admin Test Newer',
		'Published',
		'November 1, 2026'
	]);
	await expect(rows.nth(2).getByRole('cell')).toHaveText([
		'Admin Test Unpublished',
		'Draft',
		'October 15, 2026'
	]);
	await expect(rows.nth(3).getByRole('cell')).toHaveText([
		'Admin Test Older',
		'Published',
		'October 1, 2026'
	]);

	// Each post links to its page.
	await page.getByRole('link', { name: 'Admin Test Newer' }).click();
	const [newer] = await sql`select id from posts where title = 'Admin Test Newer'`;
	await expect(page).toHaveURL(`/admin/blog/${newer?.id}`);
	await expect(page).toHaveTitle('Admin Test Newer | Admin | Ohio Breweries');

	// A post that doesn't exist isn't found.
	for (const path of ['/admin/blog/999999999', '/admin/blog/999999999/preview']) {
		expect((await page.goto(path))?.status()).toBe(404);
	}
});

test('a cover image is shrunk to a JPEG, shown in admin, and can be removed', async ({
	page,
	sql
}) => {
	const id = await addPost(sql);
	// A screenshot of the site, 1280 by 720 pixels, is the image.
	await page.goto('/');
	const png = await page.screenshot();
	await signIn(page.context());
	await page.goto(`/admin/blog/${id}`);
	await started(page);
	await expect(page.getByRole('img', { name: 'Current cover' })).toHaveCount(0);

	await page.getByLabel('Upload a cover image').setInputFiles({
		name: 'site.png',
		mimeType: 'image/png',
		buffer: png
	});
	await save(page);
	await expect(page.getByRole('status')).toHaveText('Saved.');
	await expect(page.getByLabel('Upload a new cover image')).toHaveValue('');

	// The browser sent it as a JPEG, 1000 pixels wide, and admin shows it.
	const [stored] = await sql<[{ cover: Buffer; cover_type: string }]>`
		select cover, cover_type from posts where id = ${id}
	`;
	expect(stored.cover_type).toBe('image/jpeg');
	expect(stored.cover.subarray(0, 3)).toEqual(Buffer.from([0xff, 0xd8, 0xff]));
	const size = (img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight];
	const shown = page.getByRole('img', { name: 'Current cover' });
	await expect.poll(() => shown.evaluate(size)).toEqual([1000, 563]);

	// So does the preview.
	await page.getByRole('link', { name: 'Preview' }).click();
	const cover = page.getByRole('article').locator('img');
	await expect.poll(() => cover.evaluate(size)).toEqual([1000, 563]);

	// Only the owner gets it, and no browser keeps it.
	const image = await page.request.get(`/admin/blog/${id}/cover`);
	expect(image.status()).toBe(200);
	expect(image.headers()['content-type']).toBe('image/jpeg');
	expect(image.headers()['cache-control']).toBe('no-store');
	expect(await image.body()).toEqual(stored.cover);

	await page.goBack();
	await page.getByLabel('Remove the cover image').check();
	await save(page);
	await expect(page.getByRole('status')).toHaveText('Saved.');
	await expect(shown).toHaveCount(0);
	expect(await sql`select cover, cover_type from posts where id = ${id}`).toEqual([
		{ cover: null, cover_type: null }
	]);
	expect((await page.request.get(`/admin/blog/${id}/cover`)).status()).toBe(404);
});

test('a post is deleted only once that is confirmed', async ({ page, sql }) => {
	const id = await addPost(sql, { status: 'published', published_on: '2026-12-01' });
	await signIn(page.context());
	await page.goto(`/admin/blog/${id}`);
	await started(page);

	// Cancelling, or pressing Escape, keeps it.
	const dialog = page.getByRole('dialog', { name: 'Delete “Admin Test Post”?' });
	await expect(dialog).toBeHidden();
	await page.getByRole('button', { name: 'Delete post' }).click();
	await expect(dialog).toBeVisible();
	await expect(dialog).toContainText("It can't be undone.");
	await dialog.getByRole('button', { name: 'Cancel' }).click();
	await expect(dialog).toBeHidden();
	await page.getByRole('button', { name: 'Delete post' }).click();
	await page.keyboard.press('Escape');
	await expect(dialog).toBeHidden();
	expect(await sql`select title from posts where id = ${id}`).toEqual([
		{ title: 'Admin Test Post' }
	]);

	await page.getByRole('button', { name: 'Delete post' }).click();
	await dialog.getByRole('button', { name: 'Delete', exact: true }).click();
	await expect(page).toHaveURL('/admin/blog');
	await expect(page.getByRole('link', { name: 'Admin Test Post' })).toHaveCount(0);
	expect(await sql`select title from posts where id = ${id}`).toEqual([]);
	expect((await page.goto(`/admin/blog/${id}`))?.status()).toBe(404);
});
