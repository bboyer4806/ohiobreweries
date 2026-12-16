<script lang="ts">
	import { formatPublishDate } from '#lib/posts.ts';

	interface Props {
		title: string;
		/** The date the blog shows it under, YYYY-MM-DD. A draft may not have one yet. */
		publishedOn: string | null;
		/** Its cover image's address, if it has one */
		cover: string | null;
		/** Its body as HTML, which renderMarkdown() made from its Markdown */
		html: string;
	}

	let { title, publishedOn, cover, html }: Props = $props();
</script>

<!-- A blog post as the blog shows it. Admin's preview shows a post with it, and so will the blog's
	own pages (OBW-12). -->
<article>
	<h1>{title}</h1>
	{#if publishedOn}
		<p class="date"><time datetime={publishedOn}>{formatPublishDate(publishedOn)}</time></p>
	{/if}
	{#if cover}
		<!-- The title says what the post is about, so the cover needs no words of its own. -->
		<img src={cover} alt="" />
	{/if}
	<!-- Only HTML that Markdown makes: renderMarkdown() shows HTML written in a post as text. -->
	<div class="body">
		{@html html}
	</div>
</article>

<style>
	article {
		max-width: 42rem;
		margin: 0 auto;
	}

	h1 {
		margin-bottom: 0.5rem;
	}

	.date {
		margin-top: 0;
		font-weight: 600;
	}

	img {
		display: block;
		width: 100%;
		height: auto;
		border-radius: 0.25rem;
	}

	.body :global(blockquote) {
		margin-left: 0;
		padding-left: 1rem;
		border-left: 0.25rem solid var(--color-malt);
	}

	.body :global(code) {
		padding: 0 0.25rem;
		border-radius: 0.25rem;
		background: var(--color-malt);
		font-size: 0.9em;
	}

	.body :global(pre) {
		overflow-x: auto;
		padding: 0.75rem 1rem;
		border-radius: 0.25rem;
		background: var(--color-malt);
	}

	.body :global(pre code) {
		padding: 0;
	}
</style>
