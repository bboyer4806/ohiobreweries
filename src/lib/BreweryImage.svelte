<script lang="ts">
	import type { Attachment } from 'svelte/attachments';
	import { imageUrl, initials } from '#lib/breweries.ts';

	interface Props {
		/** The brewery whose image it is. Its image_hash is null when it has none. */
		brewery: { id: number; name: string; image_hash: string | null };
	}

	let { brewery }: Props = $props();

	const src = $derived(brewery.image_hash ? imageUrl(brewery.id, brewery.image_hash) : undefined);

	/** The address of an image that failed to load, whose place the initials take */
	let failed = $state<string>();

	/**
	 * Has the initials take the place of the image at `src` once it fails to load, or if it already
	 * had when the page started in the browser, as it can on a page rendered on the server. Svelte
	 * would render an onerror attribute there as an inline handler, which the Content Security
	 * Policy blocks, so the image's error is listened for here instead.
	 */
	function fallBack(src: string): Attachment<HTMLImageElement> {
		return (img) => {
			const fail = () => (failed = src);
			// An image that has already failed is complete, with no width.
			if (img.complete && img.naturalWidth === 0) fail();
			img.addEventListener('error', fail);
			return () => img.removeEventListener('error', fail);
		};
	}
</script>

<!-- A brewery's image, or its initials in its place when it has none or it fails to load. Neither
	adds anything to the brewery's name, which is always next to it. The browser loads the image
	once it's near the screen, so the breweries list loads only the images it shows. -->
<div class="image">
	{#if src && src !== failed}
		<img {src} alt="" loading="lazy" {@attach fallBack(src)} />
	{:else}
		<span aria-hidden="true">{initials(brewery.name)}</span>
	{/if}
</div>

<style>
	/* A square of one size, whatever's in it, so nothing moves as the image loads, or as the
		initials take its place. The initials are in foam on copper, as the map's pins are. */
	.image {
		display: flex;
		flex: none;
		align-items: center;
		justify-content: center;
		width: 5rem;
		height: 5rem;
		overflow: hidden;
		border-radius: 0.25rem;
		background: var(--color-copper);
		color: var(--color-foam);
		font-family: var(--font-display);
		font-size: 2rem;
		font-weight: 700;
		line-height: 1;
	}

	img {
		width: 100%;
		height: 100%;
		object-fit: cover;
	}
</style>
