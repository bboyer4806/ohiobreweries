<script lang="ts">
	import { select } from 'd3-selection';
	import { zoom, zoomIdentity } from 'd3-zoom';
	import { height, outline, position, width } from '#lib/ohio-map.ts';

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
	// map's edges, so Ohio never leaves the map.
	let transform = $state.raw(zoomIdentity);
	const zooming = zoom<SVGSVGElement, unknown>()
		.scaleExtent([1, MAX_ZOOM])
		.translateExtent([
			[0, 0],
			[width, height]
		])
		.on('zoom', (event) => (transform = event.transform));

	let svg: SVGSVGElement;

	/** Lets the map zoom and pan: with the mouse wheel, by dragging, and by pinching */
	function zoomable(element: SVGSVGElement) {
		select(element).call(zooming);
	}

	// Each pin's place on the map at its widest, as a percentage of the map's width and height.
	const pins = $derived(
		breweries.map(({ id, name, latitude, longitude }) => {
			const [x, y] = position(latitude, longitude);
			return { id, name, left: (x / width) * 100, top: (y / height) * 100 };
		})
	);

	// The pins' layer zooms and pans as the map does. It's the map's size, so the map's units are
	// percentages of it. Each pin undoes the layer's scale, so pins keep their size.
	const pinsTransform = $derived.by(() => {
		const { x, y, k } = transform;
		return `translate(${(x / width) * 100}%, ${(y / height) * 100}%) scale(${k})`;
	});

	// The outline's id, for the shadow and the land, which both draw it.
	const uid = $props.id();
	const outlineId = `${uid}-ohio`;
</script>

<!-- Ohio alone, drawn from its outline rather than map tiles, with a pin for each brewery. -->
<div class="map" role="group" aria-label="Map of Ohio's breweries" style:--ratio={width / height}>
	<svg viewBox="0 0 {width} {height}" aria-hidden="true" bind:this={svg} {@attach zoomable}>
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
	<div class="pins" style:transform={pinsTransform} style:--zoom={transform.k}>
		{#each pins as pin (pin.id)}
			<span
				class="pin"
				role="img"
				aria-label={pin.name}
				style:left="{pin.left}%"
				style:top="{pin.top}%"
			></span>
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

	.pins {
		position: absolute;
		inset: 0;
		transform-origin: 0 0;
		/* Drags and the mouse wheel go through to the map. */
		pointer-events: none;
	}

	/* Centered on its brewery, and undoing the layer's scale, so it keeps its size. */
	.pin {
		position: absolute;
		width: 0.875rem;
		height: 0.875rem;
		border: 2px solid var(--color-foam);
		border-radius: 50%;
		background: var(--color-copper);
		box-shadow: 0 0 0 1px var(--color-stout);
		transform: translate(-50%, -50%) scale(calc(1 / var(--zoom)));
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
