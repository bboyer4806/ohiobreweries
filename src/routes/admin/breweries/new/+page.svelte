<script lang="ts">
	import { newBreweryForm } from '#lib/breweries.ts';
	import BreweryForm from '#lib/BreweryForm.svelte';
	import type { PageProps } from './$types';

	let { form }: PageProps = $props();
</script>

<svelte:head>
	<title>Add a brewery | Admin | Ohio Breweries</title>
</svelte:head>

<p><a href="/admin">Admin</a> › <a href="/admin/breweries">Breweries</a></p>
<h1>Add a brewery</h1>
<BreweryForm values={form?.values ?? newBreweryForm} error={form?.error} submit="Add brewery" />
