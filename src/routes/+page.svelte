<script lang="ts">
	import BreweryMap from '#lib/BreweryMap.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head>
	<title>Ohio Breweries</title>
</svelte:head>

<h1>Ohio Breweries</h1>
<p>Every open brewery in Ohio, on one map.</p>
<BreweryMap breweries={data.breweries} />

<style>
	h1,
	p {
		text-align: center;
	}
</style>
