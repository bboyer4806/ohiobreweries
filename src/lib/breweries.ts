// What the server and the pages in the browser share about breweries.

/** A brewery's status, as the database stores it */
export type Status = 'open' | 'coming soon' | 'closed';

/** How the site names each status, in the order admin's form offers them */
export const statusNames: Record<Status, string> = {
	open: 'Open',
	'coming soon': 'Coming soon',
	closed: 'Closed'
};

/**
 * The earliest year admin's form takes for when a brewery opened: before Ohio's first breweries,
 * but late enough to catch a mistyped year.
 */
export const FIRST_YEAR_OPENED = 1800;

/** Ohio's regions, as the database names them (schema.ts), from northwest to southeast */
export const regions = ['Northwest', 'Northeast', 'Central', 'Southwest', 'Southeast'] as const;

export type Region = (typeof regions)[number];

/**
 * An open brewery on the home page's map: where its pin goes, and what its card shows. An open
 * brewery always has its full location (AGENTS.md, "Code").
 */
export interface MapBrewery {
	id: number;
	name: string;
	street: string;
	city: string;
	latitude: number;
	longitude: number;
	website: string | null;
	/** For howLongOpen(). Null when the year it opened isn't known. */
	years_open: number | null;
	has_food: boolean;
	dog_friendly: boolean;
	kid_friendly: boolean;
	/** For imageUrl(). Null when it has no image. */
	image_hash: string | null;
}

/** An open brewery in the breweries list: what its entry shows, and what the list sorts it by */
export interface ListBrewery {
	id: number;
	name: string;
	city: string;
	region: Region;
	website: string | null;
	/** For howLongOpen(). Null when the year it opened isn't known. */
	years_open: number | null;
	has_food: boolean;
	dog_friendly: boolean;
	kid_friendly: boolean;
	/** For imageUrl(). Null when it has no image. */
	image_hash: string | null;
}

/**
 * How long a brewery has been open, as its card and the list say it, from its years open: this
 * year less the year it opened, the only part of the date known. The server works that out, so a
 * page rendered there and in the browser agree on it.
 */
export function howLongOpen(years: number): string {
	if (years === 0) return 'Opened this year';
	return `Open ${years} ${years === 1 ? 'year' : 'years'}`;
}

/**
 * The address of a brewery's image. It carries the image's hash, so a page whose brewery gets a
 * new image asks for the new one instead of showing the one the browser has.
 */
export function imageUrl(id: number, imageHash: string): string {
	return `/breweries/${id}/image?v=${imageHash}`;
}

/**
 * A brewery's initials, which take its image's place when it has none: the first letter or digit
 * of each of the first two words of its name, less a leading "The", in capitals.
 */
export function initials(name: string): string {
	return name
		.replace(/^the\s+/i, '')
		.split(/\s+/)
		.map((word) => word.match(/[\p{L}\p{N}]/u)?.[0])
		.filter((first) => first !== undefined)
		.slice(0, 2)
		.join('')
		.toUpperCase();
}

/**
 * Admin's form for a brewery, as the text of its fields and whether its boxes are checked. A form
 * that can't be saved comes back with what was entered.
 */
export interface BreweryFormValues {
	name: string;
	status: string;
	street: string;
	city: string;
	latitude: string;
	longitude: string;
	website: string;
	phone: string;
	year_opened: string;
	has_food: boolean;
	dog_friendly: boolean;
	kid_friendly: boolean;
	description: string;
}

/** Admin's form for a new brewery */
export const newBreweryForm: BreweryFormValues = {
	name: '',
	status: 'open',
	street: '',
	city: '',
	latitude: '',
	longitude: '',
	website: '',
	phone: '',
	year_opened: '',
	has_food: false,
	dog_friendly: false,
	kid_friendly: false,
	description: ''
};
