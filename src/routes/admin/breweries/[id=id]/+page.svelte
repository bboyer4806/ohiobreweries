<script lang="ts">
	import BreweryForm from '#lib/BreweryForm.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();
</script>

<svelte:head>
	<title>{data.brewery.name} | Admin | Ohio Breweries</title>
</svelte:head>

<p><a href="/admin">Admin</a> › <a href="/admin/breweries">Breweries</a></p>
<h1>{data.brewery.name}</h1>
<BreweryForm
	values={form?.values ?? data.values}
	error={form?.error}
	saved={form?.saved}
	brewery={data.brewery}
	submit="Save"
/>
