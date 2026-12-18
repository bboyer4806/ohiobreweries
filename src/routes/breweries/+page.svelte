<script lang="ts">
	import { afterNavigate, goto } from '$app/navigation';
	import { page } from '$app/state';
	import BreweryList from '#lib/BreweryList.svelte';
	import { regions, type Region } from '#lib/breweries.ts';
	import {
		everyBrewery,
		readView,
		shown,
		sortNames,
		viewQuery,
		years,
		type Sort,
		type View
	} from '#lib/brewery-list.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// What the list shows, as the page's address asks.
	let view = $state(readView(page.url.searchParams));
	const found = $derived(shown(data.breweries, view));

	// Coming to an address another way, such as by the header's Breweries link or Back, shows what
	// that address asks for. The page's own changes to its address, with goto(), only keep up with
	// its view, which can change again before one is done.
	afterNavigate(({ type }) => {
		if (type !== 'goto') view = readView(page.url.searchParams);
	});

	/**
	 * Changes what the list shows, and the page's address with it, so the view can be shared or
	 * bookmarked. The new address takes the old one's place, rather than adding to the history, so
	 * Back leaves the page, and the page stays where it is, with the focus where it was.
	 */
	function change(changes: Partial<View>) {
		view = { ...view, ...changes };
		const query = viewQuery(view);
		goto(query ? `?${query}` : page.url.pathname, { replace: true, reset: false });
	}

	const breweries = (count: number) => `${count} ${count === 1 ? 'brewery' : 'breweries'}`;
</script>

<svelte:head>
	<title>Breweries | Ohio Breweries</title>
</svelte:head>

<h1>Breweries</h1>
<p>Every open brewery in Ohio, in one list.</p>

<search>
	<label class="field search">
		Search by name or city
		<input
			type="search"
			value={view.search}
			oninput={(event) => change({ search: event.currentTarget.value })}
		/>
	</label>
	<label class="field">
		Region
		<select
			value={view.region ?? ''}
			onchange={(event) => change({ region: (event.currentTarget.value || null) as Region | null })}
		>
			<option value="">All of Ohio</option>
			{#each regions as region (region)}
				<option value={region}>{region} Ohio</option>
			{/each}
		</select>
	</label>
	<label class="field">
		Sort by
		<select
			value={view.sort}
			onchange={(event) => change({ sort: event.currentTarget.value as Sort })}
		>
			{#each Object.entries(sortNames) as [sort, name] (sort)}
				<option value={sort}>{name}</option>
			{/each}
		</select>
	</label>
	<fieldset>
		<legend>Years open</legend>
		<div class="years">
			<label>
				At least
				<input
					type="number"
					min="0"
					value={view.minYears ?? ''}
					oninput={(event) => change({ minYears: years(event.currentTarget.value) })}
				/>
			</label>
			<label>
				At most
				<input
					type="number"
					min="0"
					value={view.maxYears ?? ''}
					oninput={(event) => change({ maxYears: years(event.currentTarget.value) })}
				/>
			</label>
		</div>
	</fieldset>
	<div class="offers">
		<label>
			<input
				type="checkbox"
				checked={view.food}
				onchange={(event) => change({ food: event.currentTarget.checked })}
			/>
			Has food
		</label>
		<label>
			<input
				type="checkbox"
				checked={view.dogs}
				onchange={(event) => change({ dogs: event.currentTarget.checked })}
			/>
			Dog friendly
		</label>
		<label>
			<input
				type="checkbox"
				checked={view.kids}
				onchange={(event) => change({ kids: event.currentTarget.checked })}
			/>
			Kid friendly
		</label>
	</div>
	<div class="results">
		<p role="status">
			{found.length === data.breweries.length
				? breweries(found.length)
				: `${found.length} of ${breweries(data.breweries.length)}`}
		</p>
		<!-- Clears the search and every filter, and keeps the order. -->
		<button type="button" onclick={() => change({ ...everyBrewery, sort: view.sort })}>
			Clear filters
		</button>
	</div>
</search>

<BreweryList breweries={found} />

<style>
	/* The search grows to take what room the region and order leave it, and everything wraps onto
		as many rows as it takes: at phone width, the search has a row of its own. */
	search {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem 1.5rem;
		align-items: flex-end;
		margin-bottom: 1.5rem;
	}

	.field,
	legend {
		font-weight: 600;
	}

	.field {
		display: flex;
		flex: 1 1 10rem;
		flex-direction: column;
	}

	.search {
		flex-basis: 20rem;
		flex-grow: 3;
	}

	input:not([type='checkbox']),
	select {
		padding: 0.25rem 0.5rem;
		border: 1px solid var(--color-stout);
		border-radius: 0.25rem;
		background: white;
		font-weight: normal;
	}

	fieldset {
		margin: 0;
		padding: 0;
		border: none;
	}

	legend {
		padding: 0;
	}

	.years,
	.offers,
	.results {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1rem;
		align-items: center;
	}

	.years input {
		width: 5rem;
		margin-left: 0.25rem;
	}

	.offers label {
		display: flex;
		gap: 0.5rem;
		align-items: center;
	}

	.results {
		flex-basis: 100%;
	}

	.results p {
		margin: 0;
		font-weight: 600;
	}

	button {
		padding: 0.25rem 1rem;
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
</style>
