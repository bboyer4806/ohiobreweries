<script lang="ts">
	import { imageUrl, type MapBrewery } from '#lib/breweries.ts';

	interface Props {
		brewery: MapBrewery;
	}

	let { brewery }: Props = $props();

	// How long it's been open: this year less the year it opened, the only part of the date known.
	const yearsOpen = $derived.by(() => {
		if (brewery.year_opened === null) return undefined;
		const years = new Date().getFullYear() - brewery.year_opened;
		if (years === 0) return 'Opened this year';
		return `Open ${years} ${years === 1 ? 'year' : 'years'}`;
	});

	// Directions in Google Maps, to the brewery by its name and address, which Google matches to its
	// place (https://developers.google.com/maps/documentation/urls/get-started#directions-action).
	const directions = $derived(
		`https://www.google.com/maps/dir/?${new URLSearchParams({
			api: '1',
			destination: `${brewery.name}, ${brewery.street}, ${brewery.city}, OH`
		})}`
	);
</script>

<!-- A brewery at a glance: its image, name, city, how long it's been open, what it offers, and
	links to its website and directions, which open in a new tab, so the map stays as it was. -->
<article>
	{#if brewery.image_hash}
		<img src={imageUrl(brewery.id, brewery.image_hash)} alt="" />
	{/if}
	<div class="about">
		<h2>{brewery.name}</h2>
		<p>
			{brewery.city}
			{#if yearsOpen}<br />{yearsOpen}{/if}
		</p>
		{#if brewery.has_food || brewery.dog_friendly || brewery.kid_friendly}
			<ul class="offers">
				{#if brewery.has_food}
					<li>
						<svg viewBox="0 0 24 24" role="img">
							<title>Has food</title>
							<path d="M5 3v5M8 3v5M11 3v5M5 8a3 3 0 0 0 6 0M8 11v10" />
							<path d="M18 21V3c-2.5 1.5-3.5 4.5-3.5 9H18" />
						</svg>
					</li>
				{/if}
				{#if brewery.dog_friendly}
					<li>
						<svg viewBox="0 0 24 24" role="img">
							<title>Dog friendly</title>
							<path
								d="M12 13.5c-2.6 0-4.8 2.9-4.8 4.9 0 1.5 1.1 2.6 2.6 2.6.9 0 1.5-.4 2.2-.4s1.3.4 2.2.4c1.5 0 2.6-1.1 2.6-2.6 0-2-2.2-4.9-4.8-4.9Z"
							/>
							<circle cx="5" cy="11" r="1.6" />
							<circle cx="9" cy="6.5" r="1.6" />
							<circle cx="15" cy="6.5" r="1.6" />
							<circle cx="19" cy="11" r="1.6" />
						</svg>
					</li>
				{/if}
				{#if brewery.kid_friendly}
					<li>
						<svg viewBox="0 0 24 24" role="img">
							<title>Kid friendly</title>
							<circle cx="12" cy="5" r="2.5" />
							<path d="M6 8.5l6 2.5 6-2.5M12 11v4.5M12 15.5 9 21M12 15.5l3 5.5" />
						</svg>
					</li>
				{/if}
			</ul>
		{/if}
		<p class="links">
			{#if brewery.website}
				<a href={brewery.website} target="_blank">Website</a>
			{/if}
			<a href={directions} target="_blank">Directions</a>
		</p>
	</div>
</article>

<style>
	article {
		display: flex;
		gap: 0.75rem;
		padding: 0.75rem;
	}

	/* The same size whatever the image's shape, so the card doesn't move as it loads. */
	img {
		flex: none;
		width: 5rem;
		height: 5rem;
		border-radius: 0.25rem;
		object-fit: cover;
	}

	.about {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
	}

	h2 {
		margin: 0;
		font-size: 1.125rem;
		overflow-wrap: anywhere;
	}

	p {
		margin: 0;
		font-size: 1rem;
		line-height: 1.35;
	}

	.offers {
		display: flex;
		gap: 0.5rem;
		margin: 0.125rem 0;
		padding: 0;
		list-style: none;
		color: var(--color-copper);
	}

	svg {
		display: block;
		width: 1.5rem;
		height: 1.5rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.75;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.links {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1rem;
		font-weight: 600;
	}
</style>
