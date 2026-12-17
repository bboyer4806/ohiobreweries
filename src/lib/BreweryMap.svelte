<script lang="ts">
	import { pointer, select } from 'd3-selection';
	import { zoom, zoomIdentity } from 'd3-zoom';
	import { tick } from 'svelte';
	import BreweryCard from '#lib/BreweryCard.svelte';
	import type { MapBrewery } from '#lib/breweries.ts';
	import { height, outline, position, width } from '#lib/ohio-map.ts';
	import {
		GROUP_SIZE,
		PIN_SIZE,
		groupPins,
		isPin,
		markerSize,
		type Group,
		type Marker,
		type Pin
	} from '#lib/pin-groups.ts';

	interface Props {
		/** The breweries to pin to the map, at their map positions, with what their cards show */
		breweries: MapBrewery[];
	}

	let { breweries }: Props = $props();

	/** How far the map zooms in: to Ohio 16 times as wide */
	const MAX_ZOOM = 16;

	/** How far Ohio's shadow falls, right and down, in the map's units */
	const SHADOW = 8;

	/**
	 * How far outside a marker a click, tap or the mouse still counts as on it, in rem: a pin, 1rem
	 * across, takes them 1.5rem across, the least WCAG asks of a target. A card starts this far
	 * past its marker's edge, so the mouse goes straight from one onto the other.
	 */
	const REACH = 0.25;

	// How far the map is zoomed in and panned, as d3-zoom keeps it: scaled by k, then moved by x and
	// y, in the map's units. It zooms out no further than all of Ohio, and pans no further than the
	// map's edges, so Ohio never leaves the map. A click that moves the mouse a few pixels is still a
	// click, on a marker, rather than a drag.
	let transform = $state.raw(zoomIdentity);
	const zooming = zoom<SVGSVGElement, unknown>()
		.scaleExtent([1, MAX_ZOOM])
		.translateExtent([
			[0, 0],
			[width, height]
		])
		.clickDistance(3)
		.on('zoom', (event) => (transform = event.transform));

	let map: HTMLDivElement;
	let svg: SVGSVGElement;

	/** Lets the map zoom and pan: with the mouse wheel, by dragging, and by pinching */
	function zoomable(element: SVGSVGElement) {
		select(element).call(zooming);
	}

	// Each brewery's pin, at its place on the map, and each brewery by its id, for its card.
	const pins = $derived(
		breweries.map(({ id, name, latitude, longitude }) => {
			const [x, y] = position(latitude, longitude);
			return { id, name, x, y };
		})
	);
	const byId = $derived(new Map(breweries.map((brewery) => [brewery.id, brewery])));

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
	 * The marker under a click, a tap or the mouse on the map, if there's one: the one whose edge is
	 * nearest, within REACH. Clicks and the mouse go through the markers, as drags do, so the map
	 * finds the marker under them itself.
	 */
	function markerAt(event: MouseEvent): Marker | undefined {
		const [x, y] = transform.invert(pointer(event, svg));
		const remPerZoomedUnit = remPerUnit * transform.k;
		let found: Marker | undefined;
		let nearest = REACH;
		for (const marker of markers) {
			const distance = Math.hypot(marker.x - x, marker.y - y) * remPerZoomedUnit;
			const fromEdge = distance - markerSize(marker) / 2;
			if (fromEdge <= nearest) {
				found = marker;
				nearest = fromEdge;
			}
		}
		return found;
	}

	// The card: a brewery's, from its pin, or a list of a group's breweries, from a group that no
	// zoom splits. Hovering a pin with the mouse opens its card, until the mouse moves away from the
	// pin and the card. Clicking, tapping or pressing a marker opens its card until it's closed: by
	// its Close button, Escape, or a click or tap anywhere else.
	let hovered = $state.raw<Pin>();
	let opened = $state.raw<Marker>();
	let cardElement = $state<HTMLElement>();
	/** The marker's button, when the keyboard opened the card, to give the focus back to */
	let opener: HTMLButtonElement | undefined;

	// The card next to its marker, as percentages of the map: below the marker on the map's top
	// half, and above it on the bottom half, where there's more room. It shows only while its marker
	// is on the map, not once the map has panned away from it or zoomed out to a group holding it.
	const card = $derived.by(() => {
		const marker = opened ?? hovered;
		if (!marker || !markers.includes(marker)) return undefined;
		const [x, y] = transform.apply([marker.x, marker.y]);
		if (x < 0 || x > width || y < 0 || y > height) return undefined;
		const shown = isPin(marker) ? [marker] : marker.pins;
		return {
			x: (x / width) * 100,
			y: (y / height) * 100,
			size: markerSize(marker),
			label: isPin(marker) ? marker.name : `${marker.pins.length} breweries`,
			breweries: shown.map(({ id }) => byId.get(id)!).sort((a, b) => a.name.localeCompare(b.name))
		};
	});

	/**
	 * What clicking, tapping or pressing a marker does: a pin opens its brewery's card, and a group
	 * zooms in on it, or opens a card listing its breweries if no zoom splits it. From the keyboard,
	 * `button` is the marker's: the card takes the focus, with the map moved to it if it was off it.
	 */
	async function activate(marker: Marker, button?: HTMLButtonElement) {
		if (!isPin(marker) && marker.splitsAt < Infinity) {
			close();
			zoomInOn(marker);
			return;
		}
		opened = marker;
		opener = button;
		if (!button) return;
		if (!card) zooming.translateTo(select(svg), marker.x, marker.y);
		await tick();
		cardElement?.focus();
	}

	/** Closes the card, giving the focus back to the marker's button if the card had it */
	function close() {
		if (cardElement?.contains(document.activeElement)) opener?.focus();
		opened = undefined;
		hovered = undefined;
		opener = undefined;
	}

	/**
	 * A click or tap on the map: on a marker, it does what the marker does, and anywhere else it
	 * closes the card
	 */
	function clicked(event: MouseEvent) {
		const marker = markerAt(event);
		if (marker) activate(marker);
		else close();
	}

	// The marker the mouse is over, which shows the pointer cursor, as it can be clicked.
	let pointedAt = $state.raw<Marker>();

	/**
	 * The mouse moved over the map: over a pin, its card opens, and it stays open while the mouse
	 * is on its way to it or over it. A drag or a touch doesn't count.
	 */
	function mouseMoved(event: PointerEvent) {
		if (event.pointerType === 'touch' || event.buttons) return;
		if (cardElement?.contains(event.target as Node)) {
			pointedAt = undefined;
			return;
		}
		const marker = markerAt(event);
		pointedAt = marker;
		if (marker && isPin(marker)) hovered = marker;
		else if (!towardCard(event)) hovered = undefined;
	}

	/** The mouse left the map, which closes a card the mouse opened */
	function mouseLeft() {
		pointedAt = undefined;
		hovered = undefined;
	}

	/** Whether the mouse is between the hovered pin and its card, in the box the two span */
	function towardCard({ clientX, clientY }: PointerEvent): boolean {
		if (!hovered || !cardElement) return false;
		const box = cardElement.getBoundingClientRect();
		const svgBox = svg.getBoundingClientRect();
		const [x, y] = transform.apply([hovered.x, hovered.y]);
		const pinX = svgBox.left + (x / width) * svgBox.width;
		const pinY = svgBox.top + (y / height) * svgBox.height;
		return (
			clientX >= Math.min(box.left, pinX) &&
			clientX <= Math.max(box.right, pinX) &&
			clientY >= Math.min(box.top, pinY) &&
			clientY <= Math.max(box.bottom, pinY)
		);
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

<!-- Escape, or a click or tap outside the map, closes the card. -->
<svelte:window
	onkeydown={(event) => {
		if (event.key === 'Escape') close();
	}}
	onclick={(event) => {
		if (!event.composedPath().includes(map)) close();
	}}
/>

<!-- Ohio alone, drawn from its outline rather than map tiles, with a pin for each brewery, or a
	group of them where they would overlap, and the card of the brewery or group picked. The mouse is
	followed over the whole map, the card included. -->
<div
	class="map"
	role="group"
	aria-label="Map of Ohio's breweries"
	style:--ratio={width / height}
	style:--pin-size="{PIN_SIZE}rem"
	style:--group-size="{GROUP_SIZE}rem"
	style:--reach="{REACH}rem"
	bind:clientWidth={mapWidth}
	bind:this={map}
	onpointermove={mouseMoved}
	onpointerleave={mouseLeft}
>
	<svg
		viewBox="0 0 {width} {height}"
		aria-hidden="true"
		class:pointing={pointedAt}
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
				<button
					type="button"
					class="pin"
					aria-label={marker.name}
					style:left="{(marker.x / width) * 100}%"
					style:top="{(marker.y / height) * 100}%"
					onclick={(event) => activate(marker, event.currentTarget)}
				></button>
			{:else}
				<button
					type="button"
					class="group"
					aria-label="{marker.pins.length} breweries"
					style:left="{(marker.x / width) * 100}%"
					style:top="{(marker.y / height) * 100}%"
					onclick={(event) => activate(marker, event.currentTarget)}>{marker.pins.length}</button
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
	{#if card}
		<div
			class="card"
			class:above={card.y > 50}
			role="dialog"
			aria-label={card.label}
			tabindex="-1"
			style:--x="{card.x}%"
			style:--y="{card.y}%"
			style:--marker-size="{card.size}rem"
			bind:this={cardElement}
		>
			<button type="button" class="close" aria-label="Close" onclick={close}>×</button>
			<div class="breweries">
				{#each card.breweries as brewery (brewery.id)}
					<BreweryCard {brewery} />
				{/each}
			</div>
		</div>
	{/if}
</div>

<style>
	/* As wide as the page, but no taller than the window less the header, heading and intro above
		it, so all of Ohio shows at once. A window too short for that still gets a map 18rem tall. */
	.map {
		position: relative;
		width: min(100%, max(18rem, 100dvh - 16rem) * var(--ratio));
		aspect-ratio: var(--ratio);
		margin: 0 auto;
		/* Clipped rather than hidden, which the browser would scroll to show a marker off the map
			that has the keyboard's focus, moving the whole map inside its box. */
		overflow: clip;
	}

	svg {
		display: block;
		width: 100%;
		height: 100%;
		/* One finger pans the map and two zoom it, rather than scrolling or zooming the page. */
		touch-action: none;
		cursor: grab;
	}

	svg.pointing {
		cursor: pointer;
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
		/* Drags, pinches, the mouse wheel, clicks and the mouse go through to the map, which finds the
			marker under them itself. A touch on a marker would be lost if the marker were gone before it
			ended, as when a pinch splits its group. */
		pointer-events: none;
	}

	/* Copper, ringed in foam, then stout. Centered on its place, and undoing the layer's scale, so
		it keeps its size, which pin-groups.ts sets. */
	.pin,
	.group {
		position: absolute;
		padding: 0;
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
		color: var(--color-foam);
		font-size: 0.875rem;
		font-weight: 700;
		line-height: 1;
	}

	.pin:focus-visible,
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

	/* Next to its marker, inside the map: just past the marker's reach, centered on it but sliding
		along to stay inside the map's margin, and scrolling if it's taller than the room it has. */
	.card {
		--margin: 0.5rem;
		--width: min(18rem, 100% - 2 * var(--margin));
		--from-marker: calc(var(--marker-size) / 2 + var(--reach));
		position: absolute;
		top: calc(var(--y) + var(--from-marker));
		left: clamp(var(--margin), var(--x) - var(--width) / 2, 100% - var(--margin) - var(--width));
		display: flex;
		flex-direction: column;
		width: var(--width);
		max-height: calc(100% - var(--y) - var(--from-marker) - var(--margin));
		border: 2px solid var(--color-stout);
		border-radius: 0.5rem;
		background: var(--color-foam);
		/* Offset in amber, as Ohio's shadow is. */
		box-shadow: 0.25rem 0.25rem 0 var(--color-amber);
	}

	.card.above {
		top: auto;
		bottom: calc(100% - var(--y) + var(--from-marker));
		max-height: calc(var(--y) - var(--from-marker) - var(--margin));
	}

	.card:focus-visible {
		outline: 2px solid var(--color-copper);
		outline-offset: 2px;
	}

	.breweries {
		overflow-y: auto;
	}

	/* A group's breweries, one under another. The first one's name leaves room for the Close
		button. */
	.breweries :global(article + article) {
		border-top: 1px solid var(--color-malt);
	}

	.breweries :global(article:first-child h2) {
		padding-right: 1.75rem;
	}

	.close {
		position: absolute;
		top: 0.25rem;
		right: 0.25rem;
		z-index: 1;
		width: 2rem;
		height: 2rem;
		padding: 0;
		border: none;
		border-radius: 50%;
		background: var(--color-foam);
		color: var(--color-stout);
		font-size: 1.5rem;
		line-height: 1;
		cursor: pointer;
	}

	.close:hover {
		color: var(--color-copper);
	}
</style>
