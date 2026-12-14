import type postgres from 'postgres';
import { statusNames, type PostFormValues, type Status } from '../posts.ts';

// Admin's form for writing and editing a blog post (AGENTS.md, "Writing blog posts"): what it
// shows, and how it's checked.

/** A post as admin edits it: every field, and its cover image's hash */
export interface Post {
	id: number;
	title: string;
	/** Markdown (markdown.ts) */
	body: string;
	status: Status;
	/** The date the blog shows it under, YYYY-MM-DD. A draft may not have one yet. */
	published_on: string | null;
	/** Changes when the cover image does, for coverUrl(). Null when it has none. */
	cover_hash: string | null;
}

/** The post with this id, or undefined if there's none */
export async function findPost(sql: postgres.ISql, id: number): Promise<Post | undefined> {
	// The date as text, YYYY-MM-DD: postgres.js would make it a Date at midnight UTC.
	const [post] = await sql<Post[]>`
		select id, title, body, status, published_on::text as published_on,
			md5(cover) as cover_hash
		from posts
		where id = ${id}
	`;
	return post;
}

/** The form filled in with a post's fields */
export function formValues(post: Post): PostFormValues {
	return {
		title: post.title,
		body: post.body,
		status: post.status,
		published_on: post.published_on ?? ''
	};
}

/** The form as the browser sent it */
export function formValuesFrom(data: FormData): PostFormValues {
	const text = (name: string) => {
		const value = data.get(name);
		return typeof value === 'string' ? value : '';
	};
	return {
		title: text('title'),
		body: text('body'),
		status: text('status'),
		published_on: text('published_on')
	};
}

/** Why the form can't be saved, said so the owner can fix it */
export class InvalidPost extends Error {}

/**
 * Saves the post the form sent, new or `stored`, and returns its id. Throws InvalidPost if the form
 * can't be saved.
 */
export async function savePost(
	sql: postgres.ISql,
	stored: Post | undefined,
	data: FormData
): Promise<number> {
	const row = { ...check(formValuesFrom(data)), ...(await coverChange(data)) };
	if (stored) {
		await sql`update posts set ${sql(row)} where id = ${stored.id}`;
		return stored.id;
	}
	const [added] = await sql<[{ id: number }]>`insert into posts ${sql(row)} returning id`;
	return added.id;
}

/** A post's fields from the form, checked */
interface Fields {
	title: string;
	body: string;
	status: Status;
	published_on: string | null;
}

function check(values: PostFormValues): Fields {
	const title = values.title.trim();
	// Browsers send a text area's line breaks as \r\n.
	const body = values.body.replace(/\r\n?/g, '\n').trim();
	if (!title) throw new InvalidPost('Enter its title.');
	if (!Object.hasOwn(statusNames, values.status)) throw new InvalidPost('Choose its status.');
	const status = values.status as Status;
	if (status === 'published' && !body) {
		throw new InvalidPost('Write its body before publishing it.');
	}
	return { title, body, status, published_on: publishDate(values.published_on, status) };
}

/**
 * The date the blog shows a post under: the one entered, or for a post published without one,
 * today's. The blog shows a post as soon as it's published, so its date can't be later than that.
 */
function publishDate(text: string, status: Status): string | null {
	const date = text.trim();
	const today = todayInOhio();
	if (!date) return status === 'published' ? today : null;
	if (!isDate(date)) throw new InvalidPost('Enter a real publish date, or leave it empty.');
	if (status === 'published' && date > today) {
		throw new InvalidPost(
			"A post is on the blog as soon as it's published, so its date can't be later than today."
		);
	}
	return date;
}

/** Today's date where the site's owner and breweries are, YYYY-MM-DD */
function todayInOhio(): string {
	// Canadian English writes a date as YYYY-MM-DD.
	return new Date().toLocaleDateString('en-CA', { timeZone: 'America/New_York' });
}

/** Whether the text is a date, YYYY-MM-DD, that's on the calendar, in a year from 1000 on */
function isDate(text: string): boolean {
	const date = new Date(`${text}T00:00:00Z`);
	return (
		/^[1-9]\d{3}-\d{2}-\d{2}$/.test(text) &&
		!Number.isNaN(date.getTime()) &&
		// A day past the end of its month, such as February 30, moves on to the next month.
		date.toISOString().startsWith(text)
	);
}

/**
 * The change the form makes to a post's cover image: a new one, which the browser has shrunk to a
 * JPEG (images.ts); none, to remove it; or nothing, to keep the one it has.
 */
async function coverChange(data: FormData) {
	const file = data.get('cover');
	const remove = data.has('remove_cover');
	if (file instanceof File && file.size > 0) {
		if (remove) {
			throw new InvalidPost('Choose a new cover image or remove the current one, not both.');
		}
		if (file.type !== 'image/jpeg') throw new InvalidPost('The cover image must be a JPEG.');
		return { cover: Buffer.from(await file.arrayBuffer()), cover_type: file.type };
	}
	return remove ? { cover: null, cover_type: null } : undefined;
}
