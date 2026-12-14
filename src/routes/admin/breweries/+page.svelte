<script lang="ts">
	import { statusNames } from '#lib/breweries.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// The search finds the breweries whose name or city has the text in it, in any case.
	let search = $state('');
	const found = $derived.by(() => {
		const text = search.trim().toLowerCase();
		return data.breweries.filter(
			({ name, city }) => name.toLowerCase().includes(text) || city.toLowerCase().includes(text)
		);
	});

	const breweries = (count: number) => `${count} ${count === 1 ? 'brewery' : 'breweries'}`;
</script>

<svelte:head>
	<title>Breweries | Admin | Ohio Breweries</title>
</svelte:head>

<p><a href="/admin">Admin</a></p>
<h1>Breweries</h1>
<p><a href="/admin/breweries/new">Add a brewery</a></p>

<label class="search">
	Search by name or city
	<input type="search" bind:value={search} />
</label>
<p role="status">
	{found.length === data.breweries.length
		? breweries(found.length)
		: `${found.length} of ${breweries(data.breweries.length)}`}
</p>

{#if found.length}
	<table>
		<thead>
			<tr>
				<th>Name</th>
				<th>City</th>
				<th>Status</th>
			</tr>
		</thead>
		<tbody>
			{#each found as brewery (brewery.id)}
				<tr>
					<td><a href="/admin/breweries/{brewery.id}">{brewery.name}</a></td>
					<td>{brewery.city}</td>
					<td>{statusNames[brewery.status]}</td>
				</tr>
			{/each}
		</tbody>
	</table>
{/if}

<style>
	.search {
		display: flex;
		flex-direction: column;
		max-width: 24rem;
		font-weight: 600;
	}

	.search input {
		padding: 0.25rem 0.5rem;
		border: 1px solid var(--color-stout);
		border-radius: 0.25rem;
		font-weight: normal;
	}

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
