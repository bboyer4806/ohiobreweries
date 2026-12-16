import { boundary } from './ohio-boundary.ts';

// The map of Ohio on the home page (BreweryMap.svelte), in the units of its SVG's viewBox: Ohio's
// outline, and where a place in Ohio is on it. It uses the Mercator projection, as Google Maps
// does, so Ohio has the shape people know from there.

/** How wide the map is. Its height follows from Ohio's shape. */
export const width = 1000;

/** The space around Ohio, so pins on its border aren't cut off at the map's edge */
const margin = 20;

/** Where a place is on the Mercator projection, in radians, with y growing south as on the map */
function mercator(longitude: number, latitude: number): [number, number] {
	const radians = Math.PI / 180;
	return [longitude * radians, -Math.log(Math.tan(Math.PI / 4 + (latitude * radians) / 2))];
}

// Ohio's extent on the projection, which the map fits inside its margin.
const points = boundary.flat().map(([longitude, latitude]) => mercator(longitude, latitude));
const west = Math.min(...points.map(([x]) => x));
const east = Math.max(...points.map(([x]) => x));
const north = Math.min(...points.map(([, y]) => y));
const south = Math.max(...points.map(([, y]) => y));
const scale = (width - 2 * margin) / (east - west);

/**
 * How tall the map is, in whole units: the SVG keeps its viewBox in 32-bit floats, and d3-zoom
 * takes the map's size from there, so a size those can't hold exactly would let the map pan a
 * fraction of a unit at its widest.
 */
export const height = Math.round((south - north) * scale + 2 * margin);

/** Where a place is on the map */
export function position(latitude: number, longitude: number): [number, number] {
	const [x, y] = mercator(longitude, latitude);
	return [(x - west) * scale + margin, (y - north) * scale + margin];
}

/** Ohio's outline, as an SVG path: its mainland and its Lake Erie islands */
export const outline = boundary
	.map((ring) => {
		const corners = ring.map(([longitude, latitude]) =>
			position(latitude, longitude)
				.map((n) => Math.round(n * 10) / 10)
				.join(' ')
		);
		return `M${corners.join('L')}Z`;
	})
	.join('');
