<script lang="ts">
	import { formatPublishDate, statusNames } from '#lib/posts.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Blog posts | Admin | Ohio Breweries</title>
</svelte:head>

<p><a href="/admin">Admin</a></p>
<h1>Blog posts</h1>
<p><a href="/admin/blog/new">Write a post</a></p>

{#if data.posts.length}
	<table>
		<thead>
			<tr>
				<th>Title</th>
				<th>Status</th>
				<th>Publish date</th>
			</tr>
		</thead>
		<tbody>
			{#each data.posts as post (post.id)}
				<tr>
					<td><a href="/admin/blog/{post.id}">{post.title}</a></td>
					<td>{statusNames[post.status]}</td>
					<td>{post.published_on ? formatPublishDate(post.published_on) : ''}</td>
				</tr>
			{/each}
		</tbody>
	</table>
{:else}
	<p>No posts yet.</p>
{/if}

<style>
	table {
		width: 100%;
		border-collapse: collapse;
	}

	th,
	td {
		padding: 0.5rem 0.75rem 0.5rem 0;
		border-bottom: 1px solid var(--color-malt);
		text-align: left;
		vertical-align: top;
	}

	th {
		font-family: var(--font-display);
	}
</style>
