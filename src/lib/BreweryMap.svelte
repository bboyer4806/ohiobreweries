<script lang="ts">
	import { pointer, select } from 'd3-selection';
	import { zoom, zoomIdentity } from 'd3-zoom';
	import { height, outline, position, width } from '#lib/ohio-map.ts';
	import { GROUP_SIZE, PIN_SIZE, groupPins, isPin, type Group } from '#lib/pin-groups.ts';

	interface Props {
		/** The breweries to pin to the map, at their map positions */
		breweries: { id: number; name: string; latitude: number; longitude: number }[];
	}

	let { breweries }: Props = $props();

	/** How far the map zooms in: to Ohio 16 times as wide */
	const MAX_ZOOM = 16;

	/** How far Ohio's shadow falls, right and down, in the map's units */
	const SHADOW = 8;

	// How far the map is zoomed in and panned, as d3-zoom keeps it: scaled by k, then moved by x and
	// y, in the map's units. It zooms out no further than all of Ohio, and pans no further than the
	// map's edges, so Ohio never leaves the map. A click that moves the mouse a few pixels is still a
	// click, on a group, rather than a drag.
	let transform = $state.raw(zoomIdentity);
	const zooming = zoom<SVGSVGElement, unknown>()
		.scaleExtent([1, MAX_ZOOM])
		.translateExtent([
			[0, 0],
			[width, height]
		])
		.clickDistance(3)
		.on('zoom', (event) => (transform = event.transform));

	let svg: SVGSVGElement;

	/** Lets the map zoom and pan: with the mouse wheel, by dragging, and by pinching */
	function zoomable(element: SVGSVGElement) {
		select(element).call(zooming);
	}

	// Each brewery's pin, at its place on the map.
	const pins = $derived(
		breweries.map(({ id, name, latitude, longitude }) => {
			const [x, y] = position(latitude, longitude);
			return { id, name, x, y };
		})
	);

	// How wide the map is on the page, in CSS pixels, and how many rem each of its units is at its
	// widest. Markers keep their size in rem as the map zooms, so which would overlap depends on it.
	// Only the browser knows how wide the map is, so markers show once the page starts there.
	let mapWidth = $state(0);
	const remPerUnit = $derived(
		mapWidth && mapWidth / parseFloat(getComputedStyle(document.documentElement).fontSize) / width
	);

	// The markers at each level of zoom, and at the map's: those of the level it has zoomed in to.
	const levels = $derived(remPerUnit ? groupPins(pins, MAX_ZOOM, remPerUnit) : []);
	const markers = $derived(levels.findLast(({ zoom }) => zoom <= transform.k)?.markers ?? []);

	/**
	 * Zooms in on a group, with it in the middle of the map: twice as far, or as far as it takes to
	 * split the group, though d3-zoom zooms no further than MAX_ZOOM
	 */
	function zoomInOn(group: Group) {
		const map = select(svg);
		zooming.scaleTo(map, Math.max(2 * transform.k, group.splitsAt));
		zooming.translateTo(map, group.x, group.y);
	}

	/**
	 * Zooms in on the group under a click on the map, if there's one. Clicks go through the markers,
	 * as drags do, so the map finds the group under one itself.
	 */
	function clicked(event: MouseEvent) {
		const [x, y] = transform.invert(pointer(event, svg));
		const reach = GROUP_SIZE / 2 / (remPerUnit * transform.k);
		const group = markers.find(
			(marker): marker is Group => !isPin(marker) && Math.hypot(marker.x - x, marker.y - y) <= reach
		);
		if (group) zoomInOn(group);
	}

	// The markers' layer zooms and pans as the map does. It's the map's size, so the map's units are
	// percentages of it. Each marker undoes the layer's scale, so markers keep their size.
	const markersTransform = $derived.by(() => {
		const { x, y, k } = transform;
		return `translate(${(x / width) * 100}%, ${(y / height) * 100}%) scale(${k})`;
	});

	// The outline's id, for the shadow and the land, which both draw it.
	const uid = $props.id();
	const outlineId = `${uid}-ohio`;
</script>

<!-- Ohio alone, drawn from its outline rather than map tiles, with a pin for each brewery, or a
	group of them where they would overlap. -->
<div
	class="map"
	role="group"
	aria-label="Map of Ohio's breweries"
	style:--ratio={width / height}
	style:--pin-size="{PIN_SIZE}rem"
	style:--group-size="{GROUP_SIZE}rem"
	bind:clientWidth={mapWidth}
>
	<svg
		viewBox="0 0 {width} {height}"
		aria-hidden="true"
		bind:this={svg}
		{@attach zoomable}
		onclick={clicked}
	>
		<defs>
			<path id={outlineId} d={outline} vector-effect="non-scaling-stroke" />
		</defs>
		<use
			href="#{outlineId}"
			class="shadow"
			transform="translate({transform.x + SHADOW} {transform.y + SHADOW}) scale({transform.k})"
		/>
		<use href="#{outlineId}" class="land" transform={transform.toString()} />
	</svg>
	<div class="markers" style:transform={markersTransform} style:--zoom={transform.k}>
		{#each markers as marker (marker)}
			{#if isPin(marker)}
				<span
					class="pin"
					role="img"
					aria-label={marker.name}
					style:left="{(marker.x / width) * 100}%"
					style:top="{(marker.y / height) * 100}%"
				></span>
			{:else}
				<button
					type="button"
					class="group"
					aria-label="{marker.breweries} breweries"
					style:left="{(marker.x / width) * 100}%"
					style:top="{(marker.y / height) * 100}%"
					onclick={() => zoomInOn(marker)}>{marker.breweries}</button
				>
			{/if}
		{/each}
	</div>
	<div class="zoom">
		<button
			type="button"
			aria-label="Zoom in"
			disabled={transform.k >= MAX_ZOOM}
			onclick={() => zooming.scaleBy(select(svg), 2)}>+</button
		>
		<button
			type="button"
			aria-label="Zoom out"
			disabled={transform.k <= 1}
			onclick={() => zooming.scaleBy(select(svg), 1 / 2)}>−</button
		>
	</div>
</div>

<style>
	/* As wide as the page, but no taller than the window less the header, heading and intro above
		it, so all of Ohio shows at once. A window too short for that still gets a map 18rem tall. */
	.map {
		position: relative;
		width: min(100%, max(18rem, 100dvh - 16rem) * var(--ratio));
		aspect-ratio: var(--ratio);
		margin: 0 auto;
		overflow: hidden;
	}

	svg {
		display: block;
		width: 100%;
		height: 100%;
		/* One finger pans the map and two zoom it, rather than scrolling or zooming the page. */
		touch-action: none;
		cursor: grab;
	}

	svg:active {
		cursor: grabbing;
	}

	/* Ohio in malt, over an offset amber shadow, as on a screen-printed poster. */
	.shadow {
		fill: var(--color-amber);
	}

	.land {
		fill: var(--color-malt);
		stroke: var(--color-stout);
		stroke-width: 2;
		stroke-linejoin: round;
	}

	.markers {
		position: absolute;
		inset: 0;
		transform-origin: 0 0;
		/* Drags, pinches, the mouse wheel and clicks go through to the map, which finds the group
			under a click itself. A touch on a marker would be lost if the marker were gone before it
			ended, as when a pinch splits its group. */
		pointer-events: none;
	}

	/* Copper, ringed in foam, then stout. Centered on its place, and undoing the layer's scale, so
		it keeps its size, which pin-groups.ts sets. */
	.pin,
	.group {
		position: absolute;
		border: 1px solid var(--color-stout);
		border-radius: 50%;
		background: var(--color-copper);
		box-shadow: inset 0 0 0 2px var(--color-foam);
		transform: translate(-50%, -50%) scale(calc(1 / var(--zoom)));
	}

	.pin {
		width: var(--pin-size);
		height: var(--pin-size);
	}

	/* Bigger than a pin, with how many breweries it holds. */
	.group {
		width: var(--group-size);
		height: var(--group-size);
		padding: 0;
		color: var(--color-foam);
		font-size: 0.875rem;
		font-weight: 700;
		line-height: 1;
	}

	.group:focus-visible {
		outline: 2px solid var(--color-stout);
		outline-offset: 2px;
	}

	/* Bottom right, where West Virginia would be, so they cover none of Ohio at its widest. */
	.zoom {
		position: absolute;
		right: 0.5rem;
		bottom: 0.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
	}

	.zoom button {
		width: 2.25rem;
		height: 2.25rem;
		padding: 0;
		border: 2px solid var(--color-stout);
		border-radius: 0.25rem;
		background: var(--color-foam);
		color: var(--color-stout);
		font-size: 1.25rem;
		font-weight: 700;
		line-height: 1;
		cursor: pointer;
	}

	.zoom button:disabled {
		opacity: 0.4;
		cursor: default;
	}
</style>
