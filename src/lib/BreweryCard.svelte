<script lang="ts">
	import BreweryImage from '#lib/BreweryImage.svelte';
	import BreweryOffers from '#lib/BreweryOffers.svelte';
	import { howLongOpen, type MapBrewery } from '#lib/breweries.ts';

	interface Props {
		brewery: MapBrewery;
	}

	let { brewery }: Props = $props();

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
	<BreweryImage {brewery} />
	<div class="about">
		<h2>{brewery.name}</h2>
		<p>
			{brewery.city}
			{#if brewery.years_open !== null}<br />{howLongOpen(brewery.years_open)}{/if}
		</p>
		<BreweryOffers {brewery} />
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

	.links {
		display: flex;
		flex-wrap: wrap;
		gap: 0 1rem;
		font-weight: 600;
	}
</style>
