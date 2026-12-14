<script lang="ts">
	import BlogPost from '#lib/BlogPost.svelte';
	import { coverUrl } from '#lib/posts.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Preview: {data.post.title} | Admin | Ohio Breweries</title>
</svelte:head>

<p>
	<a href="/admin">Admin</a> › <a href="/admin/blog">Blog posts</a> ›
	<a href="/admin/blog/{data.post.id}">{data.post.title}</a>
</p>
<p class="note">
	{data.post.status === 'draft'
		? 'A preview of this draft, which only you can see.'
		: 'A preview of this post, which is on the blog.'}
</p>
<BlogPost
	title={data.post.title}
	publishedOn={data.post.published_on}
	cover={data.post.cover_hash ? coverUrl(data.post.id, data.post.cover_hash) : null}
	html={data.html}
/>

<style>
	.note {
		padding: 0.5rem 1rem;
		border-left: 0.25rem solid var(--color-amber);
		background: var(--color-malt);
	}
</style>
