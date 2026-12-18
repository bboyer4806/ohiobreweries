// What the server and the pages in the browser share about blog posts.

/** A post's status, as the database stores it */
export type Status = 'draft' | 'published';

/** How the site names each status, in the order admin's form offers them */
export const statusNames: Record<Status, string> = {
	draft: 'Draft',
	published: 'Published'
};

/**
 * The address of a post's cover image, for admin's form and preview. It carries the image's hash,
 * so a page whose post gets a new cover asks for the new one instead of showing the one it has.
 */
export function coverUrl(id: number, coverHash: string): string {
	return `/admin/blog/${id}/cover?v=${coverHash}`;
}

/**
 * The address of a published post's cover image, for the blog. Like coverUrl(), it carries the
 * image's hash, so a page whose post gets a new cover asks for the new one.
 */
export function blogCoverUrl(id: number, coverHash: string): string {
	return `/blog/${id}/cover?v=${coverHash}`;
}

/** A publish date, YYYY-MM-DD, as the site shows it, such as December 14, 2026 */
export function formatPublishDate(date: string): string {
	return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
		dateStyle: 'long',
		timeZone: 'UTC'
	});
}

/** Admin's form for a post. A form that can't be saved comes back with what was entered. */
export interface PostFormValues {
	title: string;
	body: string;
	status: string;
	published_on: string;
}

/** Admin's form for a new post, which starts as a draft */
export const newPostForm: PostFormValues = {
	title: '',
	body: '',
	status: 'draft',
	published_on: ''
};
