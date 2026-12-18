<script lang="ts">
	import BlogPost from '#lib/BlogPost.svelte';
	import { blogCoverUrl } from '#lib/posts.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.post.title} | Blog | Ohio Breweries</title>
</svelte:head>

<BlogPost
	title={data.post.title}
	publishedOn={data.post.published_on}
	cover={data.post.cover_hash ? blogCoverUrl(data.post.id, data.post.cover_hash) : null}
	html={data.html}
/>
