<script lang="ts">
	import PostForm from '#lib/PostForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let confirmDelete: HTMLDialogElement;
</script>

<svelte:head>
	<title>{data.post.title} | Admin | Ohio Breweries</title>
</svelte:head>

<p><a href="/admin">Admin</a> › <a href="/admin/blog">Blog posts</a></p>
<h1>{data.post.title}</h1>
<p><a href="/admin/blog/{data.post.id}/preview">Preview</a> the post as it was last saved.</p>
<PostForm
	values={form?.values ?? data.values}
	error={form?.error}
	saved={form?.saved}
	post={data.post}
	submit="Save"
/>

<!-- Deleting a post can't be undone, so it asks first. -->
<button type="button" class="delete-post" onclick={() => confirmDelete.showModal()}>
	Delete post
</button>
<dialog bind:this={confirmDelete} aria-labelledby="confirm-delete">
	<h2 id="confirm-delete">Delete “{data.post.title}”?</h2>
	<p>It can't be undone.</p>
	<form method="POST" action="/admin/blog/{data.post.id}/delete">
		<button class="confirm">Delete</button>
		<button type="button" onclick={() => confirmDelete.close()}>Cancel</button>
	</form>
</dialog>

<style>
	button {
		padding: 0.5rem 1.25rem;
		border: 2px solid var(--color-stout);
		border-radius: 0.25rem;
		background: none;
		color: inherit;
		font-weight: 600;
		cursor: pointer;
	}

	button:hover {
		border-color: var(--color-copper);
		color: var(--color-copper);
	}

	.delete-post {
		margin-top: 2rem;
	}

	dialog {
		max-width: min(28rem, 100% - 2rem);
		padding: 1rem 1.5rem 1.5rem;
		border: none;
		border-radius: 0.25rem;
		background: var(--color-foam);
		color: var(--color-stout);
	}

	dialog::backdrop {
		background: color-mix(in srgb, var(--color-stout) 60%, transparent);
	}

	dialog form {
		display: flex;
		gap: 0.75rem;
	}

	.confirm {
		border-color: var(--color-copper);
		background: var(--color-copper);
		color: var(--color-foam);
	}

	.confirm:hover {
		border-color: var(--color-stout);
		background: var(--color-stout);
		color: var(--color-amber);
	}
</style>
