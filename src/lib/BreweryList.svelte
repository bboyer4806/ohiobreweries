<script lang="ts">
	import BreweryImage from '#lib/BreweryImage.svelte';
	import BreweryOffers from '#lib/BreweryOffers.svelte';
	import { howLongOpen, type ListBrewery } from '#lib/breweries.ts';

	interface Props {
		/** The breweries to list, in order */
		breweries: ListBrewery[];
	}

	let { breweries }: Props = $props();
</script>

<!-- Each brewery at a glance: its image, name, city and region, how long it's been open, what it
	offers, and a link to its website, which opens in a new tab, so the list stays as it was. -->
{#if breweries.length}
	<ul>
		{#each breweries as brewery (brewery.id)}
			<li>
				<article>
					<BreweryImage {brewery} />
					<div class="about">
						<h2>{brewery.name}</h2>
						<p>
							{brewery.city}, {brewery.region} Ohio
							{#if brewery.years_open !== null}<br />{howLongOpen(brewery.years_open)}{/if}
						</p>
						<BreweryOffers {brewery} />
						{#if brewery.website}
							<p class="website"><a href={brewery.website} target="_blank">Website</a></p>
						{/if}
					</div>
				</article>
			</li>
		{/each}
	</ul>
{/if}

<style>
	/* As many columns as fit, each at least 18rem wide: one at phone width. */
	ul {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(18rem, 100%), 1fr));
		gap: 1rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	article {
		display: flex;
		height: 100%;
		gap: 0.75rem;
		padding: 0.75rem;
		border: 1px solid var(--color-malt);
		border-radius: 0.5rem;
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

	.website {
		font-weight: 600;
	}
</style>
