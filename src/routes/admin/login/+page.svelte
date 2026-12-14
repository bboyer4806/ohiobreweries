<script lang="ts">
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Sign in | Ohio Breweries</title>
</svelte:head>

<h1>Sign in to admin</h1>
<p>Only the site owner can sign in.</p>
{#if data.message}
	<p class="error" role="alert">{data.message}</p>
{/if}
<!-- A full page load, since the server sends the browser on to Google. -->
<a class="google" href="/admin/login/google" data-sveltekit-reload>Sign in with Google</a>

<style>
	.error {
		padding: 0.5rem 1rem;
		border-left: 0.25rem solid var(--color-copper);
		background: var(--color-malt);
	}

	.google {
		display: inline-block;
		padding: 0.5rem 1.25rem;
		border-radius: 0.25rem;
		background: var(--color-stout);
		color: var(--color-foam);
		font-weight: 600;
		text-decoration: none;
	}

	.google:hover {
		color: var(--color-amber);
	}
</style>
