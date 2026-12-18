import type postgres from 'postgres';
import { newPostForm, type PostFormValues } from '#lib/posts.ts';
import { excerpt, renderMarkdown } from '#lib/server/markdown.ts';
import { findPost, formValues, InvalidPost, savePost } from '#lib/server/post-form.ts';
import { expect, inRolledBackTransaction, test, todayInOhio } from './fixtures.ts';

// Blog posts in the database, admin's form for them (post-form.ts), and their Markdown, as HTML and
// as the blog's excerpts. These tests use the database directly, and each rolls its changes back.
// The pages' own tests are in admin-blog.e2e.ts and blog.e2e.ts.

test('a published post needs its publish date and its body, but a draft may have neither', async ({
	sql
}) => {
	await inRolledBackTransaction(sql, async (tx) => {
		await tx`insert into posts (title, body, status) values ('Someday', '', 'draft')`;
		const published = { title: 'Today', body: 'Hello.', status: 'published' };
		await tx`insert into posts ${tx({ ...published, published_on: '2026-12-14' })}`;
		for (const incomplete of [published, { ...published, body: '', published_on: '2026-12-14' }]) {
			await expect(tx.savepoint((sp) => sp`insert into posts ${sp(incomplete)}`)).rejects.toThrow(
				'violates check constraint'
			);
		}
	});
});

/** A cover image, as the browser sends it once it has shrunk it to a JPEG */
const jpeg = new File([Buffer.from([0xff, 0xd8, 0xff, 0xe0])], 'image.jpg', {
	type: 'image/jpeg'
});

/** Admin's form as the browser sends it: a draft's, but for `values` */
function form(values: Partial<PostFormValues>, cover?: File, removeCover = false): FormData {
	const data = new FormData();
	const filled = { ...newPostForm, title: 'Form Post', body: 'Hello.', ...values };
	for (const [name, value] of Object.entries(filled)) data.set(name, value);
	if (cover) data.set('cover', cover);
	if (removeCover) data.set('remove_cover', 'on');
	return data;
}

/** Saves a post with the form, new or stored, and returns its id */
async function save(
	tx: postgres.TransactionSql,
	id: number | undefined,
	values: Partial<PostFormValues>,
	cover?: File,
	removeCover = false
): Promise<number> {
	const stored = id === undefined ? undefined : await findPost(tx, id);
	const filled = form({ ...(stored && formValues(stored)), ...values }, cover, removeCover);
	return savePost(tx, stored, filled);
}

test("admin's form saves a post, and publishing it without a date gives it today's", async ({
	sql
}) => {
	const today = await todayInOhio(sql);
	await inRolledBackTransaction(sql, async (tx) => {
		const id = await save(tx, undefined, {
			title: '  Hop Trail  ',
			body: '\r\nFirst line\r\nSecond line \r\n\r\n'
		});
		expect(await findPost(tx, id)).toEqual({
			id,
			title: 'Hop Trail',
			body: 'First line\nSecond line',
			status: 'draft',
			published_on: null,
			cover_hash: null
		});

		await save(tx, id, { status: 'published' }, jpeg);
		const published = await findPost(tx, id);
		expect(published).toMatchObject({ status: 'published', published_on: today });
		expect(published?.cover_hash).toMatch(/^[0-9a-f]{32}$/);

		// Its date and cover stay through later edits, back to a draft and published again.
		for (const status of ['draft', 'published']) {
			await save(tx, id, { status, title: `Hop Trail, ${status}` });
			expect(await findPost(tx, id)).toMatchObject({
				status,
				published_on: today,
				cover_hash: published?.cover_hash
			});
		}

		// A date entered is kept, a draft's even if it's later than today, and so is a cover removed.
		await save(tx, id, { published_on: '2026-11-02' }, undefined, true);
		expect(await findPost(tx, id)).toMatchObject({
			published_on: '2026-11-02',
			cover_hash: null
		});
		await save(tx, id, { status: 'draft', published_on: '2099-01-01' });
		expect(await findPost(tx, id)).toMatchObject({ status: 'draft', published_on: '2099-01-01' });
	});
});

/** Why saving the form fails */
async function problem(saving: Promise<number>): Promise<string> {
	try {
		await saving;
	} catch (error) {
		if (error instanceof InvalidPost) return error.message;
		throw error;
	}
	throw new Error('The form was saved');
}

test("admin's form says what to fix, and saves nothing, when it can't save a post", async ({
	sql
}) => {
	const [{ tomorrow }] = await sql<[{ tomorrow: string }]>`
		select ((now() at time zone 'America/New_York')::date + 1)::text as tomorrow
	`;
	const date = 'Enter a real publish date, or leave it empty.';
	const problems: [Partial<PostFormValues>, string][] = [
		[{ title: ' ' }, 'Enter its title.'],
		[{ status: 'scheduled' }, 'Choose its status.'],
		[{ status: 'published', body: ' \r\n ' }, 'Write its body before publishing it.'],
		[{ published_on: '2026-02-30' }, date],
		[{ published_on: '12/14/2026' }, date],
		[{ published_on: '0000-01-01' }, date],
		[
			{ status: 'published', published_on: tomorrow },
			"A post is on the blog as soon as it's published, so its date can't be later than today."
		]
	];
	const png = new File([Buffer.from('a PNG')], 'image.png', { type: 'image/png' });

	await inRolledBackTransaction(sql, async (tx) => {
		const id = await save(tx, undefined, { title: 'Kept' }, jpeg);
		const kept = await findPost(tx, id);
		for (const [values, message] of problems) {
			expect(await problem(save(tx, undefined, values))).toBe(message);
			expect(await problem(save(tx, id, values))).toBe(message);
		}
		expect(await problem(save(tx, id, {}, png))).toBe('The cover image must be a JPEG.');
		expect(await problem(save(tx, id, {}, jpeg, true))).toBe(
			'Choose a new cover image or remove the current one, not both.'
		);
		expect(await findPost(tx, id)).toEqual(kept);
		// The new posts would have been the form's.
		expect(await tx`select id from posts where title = 'Form Post'`).toEqual([]);
	});
});

test("a post's Markdown becomes HTML, with any HTML written in it shown as text", () => {
	const markdown = [
		'## Where to start',
		'',
		'Begin at **Columbus**, then [go north](https://example.com).',
		'',
		'<script>alert(1)</script> <b>Not bold</b>',
		'',
		'[Not a link](javascript:alert(1))'
	].join('\n');
	expect(renderMarkdown(markdown)).toBe(
		[
			'<h2>Where to start</h2>',
			'<p>Begin at <strong>Columbus</strong>, then <a href="https://example.com">go north</a>.</p>',
			'<p>&lt;script&gt;alert(1)&lt;/script&gt; &lt;b&gt;Not bold&lt;/b&gt;</p>',
			'<p>[Not a link](javascript:alert(1))</p>',
			''
		].join('\n')
	);
});

test("a post's excerpt is the start of its paragraphs' words, without their Markdown", () => {
	const markdown = [
		'## Where to start',
		'',
		'Begin at **Columbus** &amp; `Cleveland`,',
		'then [head north](https://example.com) ![a map](/map.jpg)',
		'',
		'```',
		'Code',
		'```',
		'',
		'- Lager',
		'- Stout',
		'',
		'> <b>Not bold</b>'
	].join('\n');
	expect(excerpt(markdown)).toBe(
		'Begin at Columbus & Cleveland, then head north Lager Stout <b>Not bold</b>'
	);
	expect(excerpt('## Only a heading')).toBe('');

	// More than 160 characters is cut at the last whole word that fits, here before "starting", less
	// its comma, with an ellipsis. A word longer than that is cut where it has to be.
	expect(
		excerpt(
			'Ohio has more than three hundred breweries, from brewpubs in small towns to the big names ' +
				'in Cleveland and Cincinnati, and this blog visits them one by one, starting close to home.'
		)
	).toBe(
		'Ohio has more than three hundred breweries, from brewpubs in small towns to the big names ' +
			'in Cleveland and Cincinnati, and this blog visits them one by one…'
	);
	expect(excerpt('x'.repeat(161))).toBe(`${'x'.repeat(160)}…`);
	expect(excerpt('x'.repeat(160))).toBe('x'.repeat(160));
});
