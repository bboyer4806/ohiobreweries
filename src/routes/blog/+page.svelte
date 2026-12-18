<script lang="ts">
	import { blogCoverUrl, formatPublishDate } from '#lib/posts.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/** The address of one of the blog's pages: the first is /blog itself */
	const pageUrl = (page: number) => (page === 1 ? '/blog' : `/blog?page=${page}`);
</script>

<svelte:head>
	<title>{data.page === 1 ? 'Blog' : `Blog, page ${data.page}`} | Ohio Breweries</title>
</svelte:head>

<h1>Blog</h1>

{#if data.posts.length}
	<!-- Each post at a glance: its cover, title, date and the start of its body. Its title links to
		it from anywhere on its card, so the cover takes clicks too. -->
	<ul>
		{#each data.posts as post (post.id)}
			<li>
				<article>
					{#if post.cover_hash}
						<!-- The title says what the post is about, so the cover needs no words of its own. -->
						<img src={blogCoverUrl(post.id, post.cover_hash)} alt="" loading="lazy" />
					{/if}
					<div class="about">
						<h2><a href="/blog/{post.id}">{post.title}</a></h2>
						<p class="date">
							<time datetime={post.published_on}>{formatPublishDate(post.published_on)}</time>
						</p>
						{#if post.excerpt}
							<p>{post.excerpt}</p>
						{/if}
					</div>
				</article>
			</li>
		{/each}
	</ul>
{:else}
	<p>No posts yet.</p>
{/if}

<!-- Newest first, so each page further on has older posts. -->
{#if data.pages > 1}
	<nav aria-label="Pages">
		{#if data.page > 1}
			<a class="newer" href={pageUrl(data.page - 1)}>Newer posts</a>
		{/if}
		<p>Page {data.page} of {data.pages}</p>
		{#if data.page < data.pages}
			<a class="older" href={pageUrl(data.page + 1)}>Older posts</a>
		{/if}
	</nav>
{/if}

<style>
	/* As many columns as fit, each at least 18rem wide: one at phone width. */
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(18rem, 100%), 1fr));
		gap: 1.5rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	article {
		position: relative;
		height: 100%;
		overflow: hidden;
		border: 1px solid var(--color-malt);
		border-radius: 0.5rem;
	}

	article:hover {
		border-color: var(--color-copper);
	}

	/* Every cover in one shape, cropped to fit, so the cards line up. A post's page shows it all. */
	img {
		display: block;
		width: 100%;
		aspect-ratio: 16 / 9;
		object-fit: cover;
	}

	.about {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		padding: 0.75rem 1rem 1rem;
	}

	h2 {
		margin: 0;
		font-size: 1.25rem;
		overflow-wrap: anywhere;
	}

	/* The title's link, stretched over its whole card. */
	h2 a::after {
		content: '';
		position: absolute;
		inset: 0;
	}

	p {
		margin: 0;
		font-size: 1rem;
		line-height: 1.35;
	}

	.date {
		font-weight: 600;
	}

	/* Newer posts on the left and older ones on the right, with the page between them. */
	nav {
		display: grid;
		grid-template-columns: 1fr auto 1fr;
		gap: 1rem;
		align-items: center;
		margin-top: 2rem;
		font-weight: 600;
	}

	nav p {
		grid-column: 2;
	}

	.newer {
		grid-column: 1;
		justify-self: start;
	}

	.older {
		grid-column: 3;
		justify-self: end;
	}
</style>
