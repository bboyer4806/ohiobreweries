// The markers on the home page's map (BreweryMap.svelte): a pin for each brewery, but where pins
// would overlap, one group of them instead, showing how many breweries it holds. Markers keep their
// size as the map zooms, so each level of zoom has its own groups: zooming in splits them into
// smaller groups, then single pins.

/** How wide a pin is, and a group, in rem. The map's CSS takes them from here. */
export const PIN_SIZE = 1;
export const GROUP_SIZE = 2;

/** How many levels of zoom, each with its own groups, there are to each doubling of the zoom */
const LEVELS_PER_DOUBLING = 4;

/** A brewery's pin, at its map position, in the map's units (ohio-map.ts) */
export interface Pin {
	id: number;
	name: string;
	x: number;
	y: number;
}

/** Pins that would overlap, as one marker at their middle */
export interface Group {
	x: number;
	y: number;
	/** The pins of the breweries it holds */
	pins: Pin[];
	/** The zoom that splits it into smaller groups or pins, or Infinity if no zoom does */
	splitsAt: number;
}

export type Marker = Pin | Group;

/** The markers the map shows from a level's zoom until the next level's */
export interface Level {
	zoom: number;
	markers: Marker[];
}

/** Whether a marker is a brewery's own pin, rather than a group */
export function isPin(marker: Marker): marker is Pin {
	return 'id' in marker;
}

/** How wide a marker is, in rem */
export function markerSize(marker: Marker): number {
	return isPin(marker) ? PIN_SIZE : GROUP_SIZE;
}

/**
 * Groups the pins for each level of zoom, from all of Ohio, 1, to `maxZoom`, on a map whose units
 * are `remPerUnit` rem at its widest. Each level combines the markers of the level closer in
 * wherever they would overlap, so a group only ever splits as the map zooms in, and no two of a
 * level's markers overlap at its zoom, or at any closer one.
 */
export function groupPins(pins: Pin[], maxZoom: number, remPerUnit: number): Level[] {
	const levels: Level[] = [];
	let markers: Marker[] = pins;
	let closer = Infinity;
	for (let step = Math.floor(Math.log2(maxZoom) * LEVELS_PER_DOUBLING); step >= 0; step--) {
		const zoom = 2 ** (step / LEVELS_PER_DOUBLING);
		markers = combine(markers, zoom * remPerUnit, closer);
		levels.unshift({ zoom, markers });
		closer = zoom;
	}
	return levels;
}

/**
 * Combines the markers that would overlap, at `scale` rem to each of the map's units, into groups
 * that split at the zoom `splitsAt`, until no two overlap. A group is bigger than a pin, so a new
 * group can overlap markers its pins didn't.
 */
function combine(markers: Marker[], scale: number, splitsAt: number): Marker[] {
	for (;;) {
		const combined: Marker[] = [];
		for (const marker of markers) {
			// It joins the marker before it that it overlaps the most, if any: the one nearest it, as
			// a share of how near they'd be when just touching.
			let joins: Marker | undefined;
			let nearest = 1;
			for (const other of combined) {
				const distance = Math.sqrt((marker.x - other.x) ** 2 + (marker.y - other.y) ** 2);
				const near = (2 * distance * scale) / (markerSize(marker) + markerSize(other));
				if (near < nearest) {
					joins = other;
					nearest = near;
				}
			}
			if (joins) combined[combined.indexOf(joins)] = group(joins, marker, splitsAt);
			else combined.push(marker);
		}
		if (combined.length === markers.length) return combined;
		markers = combined;
	}
}

/** Two markers as one group, at their middle, weighted by how many breweries each holds */
function group(a: Marker, b: Marker, splitsAt: number): Group {
	const [inA, inB] = [held(a), held(b)];
	const pins = [...inA, ...inB];
	return {
		x: (a.x * inA.length + b.x * inB.length) / pins.length,
		y: (a.y * inA.length + b.y * inB.length) / pins.length,
		pins,
		splitsAt
	};
}

/** The pins of the breweries a marker holds */
function held(marker: Marker): Pin[] {
	return isPin(marker) ? [marker] : marker.pins;
}
