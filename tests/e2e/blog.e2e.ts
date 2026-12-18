import { createHash } from 'node:crypto';
import type { Page } from '@playwright/test';
import type postgres from 'postgres';
import { blogCoverUrl, formatPublishDate } from '#lib/posts.ts';
import { expect, started, test, todayInOhio } from './fixtures.ts';

// The blog, which lists published posts newest first, ten to a page, and has a page for each. These
// tests add posts, whose titles start "Blog Test", and delete them after. Admin's blog tests
// publish posts too, which the blog would list, so they share a lock. The blog lists any other
// posts in the database too, so the tests publish theirs today, the latest a post can be
// published, which makes them the newest, and work out from the database how many pages to expect.
test.describe.configure({ lock: 'posts' });
test.afterEach(async ({ sql }) => {
	await sql`delete from posts where title like 'Blog Test %'`;
});

/** What a test may give a post besides its title */
type Fields = Partial<{ body: string; status: string; published_on: string; cover: Buffer }>;

/**
 * Adds posts straight into the database, in order, so the last is added last: published today but
 * for their fields. Returns their ids.
 */
async function addPosts(sql: postgres.Sql, posts: ({ title: string } & Fields)[]) {
	const today = await todayInOhio(sql);
	const rows = posts.map((post) => ({
		title: post.title,
		body: post.body ?? 'Hello.',
		status: post.status ?? 'published',
		published_on: post.published_on ?? today,
		cover: post.cover ?? null,
		cover_type: post.cover ? 'image/jpeg' : null
	}));
	const added = await sql<{ id: number }[]>`insert into posts ${sql(rows)} returning id`;
	return added.map(({ id }) => id);
}

/** Yesterday's date in Ohio, YYYY-MM-DD */
async function yesterdayInOhio(sql: postgres.Sql): Promise<string> {
	const [{ yesterday }] = await sql<[{ yesterday: string }]>`
		select ((now() at time zone 'America/New_York')::date - 1)::text as yesterday
	`;
	return yesterday;
}

/** How many pages the blog has: one for each 10 published posts, and one if there are none */
async function blogPages(sql: postgres.Sql): Promise<number> {
	const [{ count }] = await sql<[{ count: number }]>`
		select count(*)::int from posts where status = 'published'
	`;
	return Math.max(1, Math.ceil(count / 10));
}

/** The titles of the posts the page lists, in order */
function titles(page: Page) {
	return page.getByRole('article').getByRole('heading', { level: 2 });
}

/** The post's entry in the list */
function entry(page: Page, title: string) {
	return page
		.getByRole('article')
		.filter({ has: page.getByRole('heading', { name: title, exact: true }) });
}

/** The titles of the posts numbered `from` to `to`, Blog Test 01 and on */
function numbered(from: number, to: number): string[] {
	const titles: string[] = [];
	for (let n = from; n <= to; n++) titles.push(`Blog Test ${String(n).padStart(2, '0')}`);
	return titles;
}

const md5 = (data: Buffer) => createHash('md5').update(data).digest('hex');

test('the header links to the blog, which lists published posts at a glance, newest first', async ({
	page,
	sql
}) => {
	// A screenshot of the blank page is a cover.
	const cover = await page.screenshot({ type: 'jpeg' });
	const today = await todayInOhio(sql);
	const yesterday = await yesterdayInOhio(sql);
	// The older post is added after the newer one, and the draft last.
	const [newer, older] = await addPosts(sql, [
		{
			title: 'Blog Test Newer',
			body: '## Where to start\n\nBegin at **Columbus**, then [head north](https://example.com/).',
			cover
		},
		{ title: 'Blog Test Older', published_on: yesterday },
		{ title: 'Blog Test Draft', status: 'draft' }
	]);
	await page.goto('/');
	await started(page);
	await page.getByRole('navigation').getByRole('link', { name: 'Blog', exact: true }).click();
	await expect(page).toHaveURL('/blog');
	await expect(page).toHaveTitle('Blog | Ohio Breweries');
	await expect(page.getByRole('heading', { level: 1 })).toHaveText('Blog');

	// Newest first, by publish date, and drafts aren't on the blog.
	await expect(titles(page).first()).toHaveText('Blog Test Newer');
	await expect(titles(page).filter({ hasText: 'Blog Test' })).toHaveText([
		'Blog Test Newer',
		'Blog Test Older'
	]);

	// A post's cover, title, date, and the start of its paragraphs, without its Markdown.
	const shown = entry(page, 'Blog Test Newer');
	const image = shown.locator('img');
	await expect(image).toHaveAttribute('src', blogCoverUrl(newer!, md5(cover)));
	await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1280);
	await expect(shown.getByRole('link')).toHaveText('Blog Test Newer');
	await expect(shown.getByRole('link')).toHaveAttribute('href', `/blog/${newer}`);
	await expect(shown.locator('time')).toHaveText(formatPublishDate(today));
	await expect(shown.locator('time')).toHaveAttribute('datetime', today);
	await expect(shown.locator('p')).toHaveText([
		formatPublishDate(today),
		'Begin at Columbus, then head north.'
	]);

	// One without a cover shows the rest.
	const plain = entry(page, 'Blog Test Older');
	await expect(plain.locator('img')).toHaveCount(0);
	await expect(plain.locator('p')).toHaveText([formatPublishDate(yesterday), 'Hello.']);
	await expect(plain.getByRole('link')).toHaveAttribute('href', `/blog/${older}`);

	// The title's link covers its card, so a click on the cover opens the post too.
	const box = await image.boundingBox();
	await page.mouse.click(box!.x + box!.width / 2, box!.y + box!.height / 2);
	await expect(page).toHaveURL(`/blog/${newer}`);
});

test('each published post has its own page, and a draft has none', async ({ page, sql }) => {
	const cover = await page.screenshot({ type: 'jpeg' });
	const today = await todayInOhio(sql);
	const body = [
		'## Where to start',
		'',
		'Begin at **Columbus**, then [head north](https://example.com/north).',
		'',
		'<b>Not bold</b>'
	].join('\n');
	const [published, draft] = await addPosts(sql, [
		{ title: 'Blog Test Hop Trail', body, cover },
		{ title: 'Blog Test Idea', status: 'draft' }
	]);
	await page.goto('/blog');
	await started(page);
	await page.getByRole('link', { name: 'Blog Test Hop Trail' }).click();
	await expect(page).toHaveURL(`/blog/${published}`);
	await expect(page).toHaveTitle('Blog Test Hop Trail | Blog | Ohio Breweries');

	// As admin's preview shows it: its title, date and cover, and its Markdown as HTML.
	const post = page.getByRole('article');
	await expect(post.getByRole('heading', { level: 1 })).toHaveText('Blog Test Hop Trail');
	await expect(post.locator('time')).toHaveText(formatPublishDate(today));
	await expect(post.locator('time')).toHaveAttribute('datetime', today);
	const image = post.locator('img');
	await expect(image).toHaveAttribute('src', blogCoverUrl(published!, md5(cover)));
	await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(1280);
	await expect(post.getByRole('heading', { level: 2 })).toHaveText('Where to start');
	await expect(post.locator('strong')).toHaveText('Columbus');
	await expect(post.getByRole('link', { name: 'head north' })).toHaveAttribute(
		'href',
		'https://example.com/north'
	);
	await expect(post.getByText('<b>Not bold</b>')).toBeVisible();

	// A draft is only in admin, and a post that doesn't exist isn't anywhere.
	for (const id of [draft, 999999999]) {
		expect((await page.goto(`/blog/${id}`))?.status()).toBe(404);
	}
});

test("a published post's cover is anyone's, until the post is a draft again", async ({
	request,
	sql
}) => {
	const cover = Buffer.from('a cover');
	const [published, draft, plain] = await addPosts(sql, [
		{ title: 'Blog Test Covered', cover },
		{ title: 'Blog Test Draft', status: 'draft', cover },
		{ title: 'Blog Test Plain' }
	]);

	// A browser that has it checks it's the same each time it shows it, and gets a 304 while it is.
	const image = await request.get(`/blog/${published}/cover`);
	expect(image.status()).toBe(200);
	expect(image.headers()).toMatchObject({
		'content-type': 'image/jpeg',
		'cache-control': 'no-cache',
		etag: `"${md5(cover)}"`,
		'x-content-type-options': 'nosniff'
	});
	expect(await image.body()).toEqual(cover);
	const again = await request.get(`/blog/${published}/cover`, {
		headers: { 'if-none-match': `"${md5(cover)}"` }
	});
	expect(again.status()).toBe(304);
	expect(await again.body()).toHaveLength(0);

	// A draft's cover is only admin's, and a post without one has none here either.
	for (const id of [draft, plain]) {
		expect((await request.get(`/blog/${id}/cover`)).status()).toBe(404);
	}
	await sql`update posts set status = 'draft' where id = ${published!}`;
	expect((await request.get(`/blog/${published}/cover`)).status()).toBe(404);
});

test('older posts are a page further on, once the blog has more than 10', async ({ page, sql }) => {
	const pages = page.getByRole('navigation', { name: 'Pages' });

	// Ten fit on the first page, the last added first. With no other posts, there's no more to the
	// blog, and nothing to page through.
	await addPosts(
		sql,
		numbered(1, 10).map((title) => ({ title }))
	);
	await page.goto('/blog');
	await expect(titles(page)).toHaveText(numbered(1, 10).reverse());
	await expect(pages).toHaveCount((await blogPages(sql)) > 1 ? 1 : 0);

	// The eleventh is the newest, so the first page goes on to a second.
	await addPosts(sql, [{ title: 'Blog Test 11' }]);
	const last = await blogPages(sql);
	await page.goto('/blog');
	await started(page);
	await expect(titles(page)).toHaveText(numbered(2, 11).reverse());
	await expect(pages.getByRole('paragraph')).toHaveText(`Page 1 of ${last}`);
	await expect(pages.getByRole('link')).toHaveText(['Older posts']);

	await pages.getByRole('link', { name: 'Older posts' }).click();
	await expect(page).toHaveURL('/blog?page=2');
	await expect(page).toHaveTitle('Blog, page 2 | Ohio Breweries');
	await expect(titles(page).first()).toHaveText('Blog Test 01');
	await expect(pages.getByRole('paragraph')).toHaveText(`Page 2 of ${last}`);
	await pages.getByRole('link', { name: 'Newer posts' }).click();
	await expect(page).toHaveURL('/blog');
	await expect(titles(page).first()).toHaveText('Blog Test 11');

	// The last page goes back only, and there's no page past it.
	await page.goto(`/blog?page=${last}`);
	await expect(pages.getByRole('link')).toHaveText(['Newer posts']);
	for (const query of [`page=${last + 1}`, 'page=0', 'page=02', 'page=two']) {
		expect((await page.goto(`/blog?${query}`))?.status()).toBe(404);
	}
});
