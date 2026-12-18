// The breweries list's view: what it searches for, which breweries it filters to, and the order it
// sorts them in. The page keeps it in its address, so a view can be shared or bookmarked.

import { regions, type ListBrewery, type Region } from '#lib/breweries.ts';

/** An order the list can be in, as the page's address names it */
export type Sort = 'name' | 'city' | 'newest' | 'oldest';

/** How the page names each order, in the order it offers them */
export const sortNames: Record<Sort, string> = {
	name: 'Name',
	city: 'City',
	newest: 'Newest first',
	oldest: 'Oldest first'
};

/** What the list shows, and in what order */
export interface View {
	/** Text to find in a brewery's name or city, in any case, as typed */
	search: string;
	/** Only breweries that have food */
	food: boolean;
	/** Only dog friendly breweries */
	dogs: boolean;
	/** Only kid friendly breweries */
	kids: boolean;
	/** Only the breweries in this region. Null for all of Ohio. */
	region: Region | null;
	/** Only the breweries open at least this many years. Null for no limit. */
	minYears: number | null;
	/** Only the breweries open at most this many years. Null for no limit. */
	maxYears: number | null;
	sort: Sort;
}

/** Every brewery, by name: the view at the page's plain address */
export const everyBrewery: View = {
	search: '',
	food: false,
	dogs: false,
	kids: false,
	region: null,
	minYears: null,
	maxYears: null,
	sort: 'name'
};

/**
 * The view that a page's address asks for. A value it doesn't know, such as a region Ohio doesn't
 * have, leaves the list as it is for every brewery.
 */
export function readView(params: Pick<URLSearchParams, 'get'>): View {
	const region = params.get('region');
	const sort = params.get('sort');
	return {
		search: params.get('search') ?? '',
		food: params.get('food') === 'yes',
		dogs: params.get('dogs') === 'yes',
		kids: params.get('kids') === 'yes',
		region: regions.find((name) => name === region) ?? null,
		minYears: years(params.get('min_years')),
		maxYears: years(params.get('max_years')),
		sort: (Object.keys(sortNames) as Sort[]).find((name) => name === sort) ?? 'name'
	};
}

/**
 * The query of the page's address for a view, with only what differs from every brewery by name,
 * so the plain address is that view, and the address is no longer than it needs to be.
 */
export function viewQuery(view: View): string {
	const params = new URLSearchParams();
	if (view.search) params.set('search', view.search);
	if (view.region) params.set('region', view.region);
	if (view.food) params.set('food', 'yes');
	if (view.dogs) params.set('dogs', 'yes');
	if (view.kids) params.set('kids', 'yes');
	if (view.minYears !== null) params.set('min_years', String(view.minYears));
	if (view.maxYears !== null) params.set('max_years', String(view.maxYears));
	if (view.sort !== 'name') params.set('sort', view.sort);
	return params.toString();
}

/** A number of years, from the page's address or a field. Null when it's empty or not a number. */
export function years(text: string | null): number | null {
	if (!text?.trim()) return null;
	const number = Number(text);
	return Number.isFinite(number) ? number : null;
}

/** The breweries a view shows, in its order */
export function shown(breweries: ListBrewery[], view: View): ListBrewery[] {
	const text = view.search.trim().toLowerCase();
	const { minYears, maxYears } = view;
	return breweries
		.filter(
			(brewery) =>
				(brewery.name.toLowerCase().includes(text) || brewery.city.toLowerCase().includes(text)) &&
				(!view.food || brewery.has_food) &&
				(!view.dogs || brewery.dog_friendly) &&
				(!view.kids || brewery.kid_friendly) &&
				(view.region === null || brewery.region === view.region) &&
				// A brewery whose age isn't known is in no range of ages.
				(minYears === null || (brewery.years_open !== null && brewery.years_open >= minYears)) &&
				(maxYears === null || (brewery.years_open !== null && brewery.years_open <= maxYears))
		)
		.sort(orders[view.sort]);
}

type Order = (a: ListBrewery, b: ListBrewery) => number;

// Alphabetical as in English, whatever the browser's language, so the list rendered on the server
// and in the browser is in the same order.
const { compare } = new Intl.Collator('en');

const byName: Order = (a, b) => compare(a.name, b.name) || compare(a.city, b.city) || a.id - b.id;

/**
 * By how long breweries have been open: the newest first, with a direction of 1, or the oldest
 * first, with -1. Breweries whose age isn't known go last either way. Those of one age go by name.
 */
function byAge(direction: 1 | -1): Order {
	return (a, b) => {
		if (a.years_open === b.years_open) return byName(a, b);
		if (a.years_open === null) return 1;
		if (b.years_open === null) return -1;
		return direction * (a.years_open - b.years_open);
	};
}

const orders: Record<Sort, Order> = {
	name: byName,
	city: (a, b) => compare(a.city, b.city) || byName(a, b),
	newest: byAge(1),
	oldest: byAge(-1)
};
