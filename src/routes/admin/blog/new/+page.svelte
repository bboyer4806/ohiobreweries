<script lang="ts">
	import { newPostForm } from '#lib/posts.ts';
	import PostForm from '#lib/PostForm.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head>
	<title>Write a post | Admin | Ohio Breweries</title>
</svelte:head>

<p><a href="/admin">Admin</a> › <a href="/admin/blog">Blog posts</a></p>
<h1>Write a post</h1>
<PostForm values={form?.values ?? newPostForm} error={form?.error} submit="Add post" />
