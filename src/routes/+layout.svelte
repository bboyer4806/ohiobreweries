<script lang="ts">
	import SiteHeader from '#lib/SiteHeader.svelte';
	import type { LayoutProps } from './$types';
	import '../app.css';

	let { children }: LayoutProps = $props();
</script>

<!-- Every page, error pages included, sits between the site's header and footer. -->
<div class="site">
	<SiteHeader />
	<main>
		{@render children()}
	</main>
	<footer>
		<p>Ohio Breweries: every Ohio brewery on one map.</p>
	</footer>
</div>

<style>
	/* Keeps the footer at the bottom of the window on short pages. */
	.site {
		display: flex;
		flex-direction: column;
		min-height: 100dvh;
	}

	main {
		flex: 1;
		width: 100%;
		max-width: var(--page-width);
		margin: 0 auto;
		padding: 2rem 1rem;
	}

	footer {
		background: var(--color-stout);
		color: var(--color-malt);
		border-top: 0.25rem solid var(--color-amber);
	}

	footer p {
		max-width: var(--page-width);
		margin: 0 auto;
		padding: 1.5rem 1rem;
	}
</style>
