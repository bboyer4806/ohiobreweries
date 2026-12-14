import type postgres from 'postgres';
import {
	FIRST_YEAR_OPENED,
	statusNames,
	type BreweryFormValues,
	type Status
} from '../breweries.ts';
import type { Geocoder } from './census.ts';

// Admin's form for adding and editing a brewery (AGENTS.md, "Managing breweries"): what it shows,
// how it's checked, and where it puts the brewery on the map.

/** A brewery as admin edits it: every field, its county's region, and its image's hash */
export interface Brewery {
	id: number;
	name: string;
	street: string | null;
	city: string;
	county: string | null;
	region: string | null;
	latitude: number | null;
	longitude: number | null;
	website: string | null;
	phone: string | null;
	year_opened: number | null;
	has_food: boolean;
	dog_friendly: boolean;
	kid_friendly: boolean;
	status: Status;
	description: string | null;
	/** Changes when the image does, for imageUrl(). Null when it has no image. */
	image_hash: string | null;
}

/** The brewery with this id, or undefined if there's none */
export async function findBrewery(sql: postgres.ISql, id: number): Promise<Brewery | undefined> {
	const [brewery] = await sql<Brewery[]>`
		select b.id, b.name, b.street, b.city, b.county, c.region, b.latitude, b.longitude, b.website,
			b.phone, b.year_opened, b.has_food, b.dog_friendly, b.kid_friendly, b.status, b.description,
			md5(b.image) as image_hash
		from breweries b left join counties c on c.name = b.county
		where b.id = ${id}
	`;
	return brewery;
}

/** The form filled in with a brewery's fields */
export function formValues(brewery: Brewery): BreweryFormValues {
	return {
		name: brewery.name,
		status: brewery.status,
		street: brewery.street ?? '',
		city: brewery.city,
		latitude: String(brewery.latitude ?? ''),
		longitude: String(brewery.longitude ?? ''),
		website: brewery.website ?? '',
		phone: brewery.phone ?? '',
		year_opened: String(brewery.year_opened ?? ''),
		has_food: brewery.has_food,
		dog_friendly: brewery.dog_friendly,
		kid_friendly: brewery.kid_friendly,
		description: brewery.description ?? ''
	};
}

/** The form as the browser sent it */
export function formValuesFrom(data: FormData): BreweryFormValues {
	const text = (name: string) => {
		const value = data.get(name);
		return typeof value === 'string' ? value : '';
	};
	return {
		name: text('name'),
		status: text('status'),
		street: text('street'),
		city: text('city'),
		latitude: text('latitude'),
		longitude: text('longitude'),
		website: text('website'),
		phone: text('phone'),
		year_opened: text('year_opened'),
		has_food: data.has('has_food'),
		dog_friendly: data.has('dog_friendly'),
		kid_friendly: data.has('kid_friendly'),
		description: text('description')
	};
}

/** Why the form can't be saved, said so the owner can fix it */
export class InvalidBrewery extends Error {}

/**
 * Saves the brewery the form sent, new or `stored`, and returns its id. Throws InvalidBrewery if
 * the form can't be saved.
 */
export async function saveBrewery(
	sql: postgres.ISql,
	stored: Brewery | undefined,
	data: FormData,
	geocoder: Geocoder
): Promise<number> {
	const fields = check(formValuesFrom(data));
	const image = await imageChange(data);
	const row = { ...fields, ...(await place(fields, stored, geocoder)), ...image };
	if (stored) {
		await sql`update breweries set ${sql(row)} where id = ${stored.id}`;
		return stored.id;
	}
	const [added] = await sql<[{ id: number }]>`insert into breweries ${sql(row)} returning id`;
	return added.id;
}

/** A brewery's fields from the form, checked. place() works out where it is from them. */
interface Fields {
	name: string;
	status: Status;
	street: string | null;
	city: string;
	latitude: number | null;
	longitude: number | null;
	website: string | null;
	phone: string | null;
	year_opened: number | null;
	has_food: boolean;
	dog_friendly: boolean;
	kid_friendly: boolean;
	description: string | null;
}

function check(values: BreweryFormValues): Fields {
	const name = values.name.trim();
	const city = values.city.trim();
	const street = optional(values.street);
	const website = optional(values.website);
	if (!name) throw new InvalidBrewery('Enter its name.');
	if (!city) throw new InvalidBrewery('Enter its city.');
	if (!Object.hasOwn(statusNames, values.status)) throw new InvalidBrewery('Choose its status.');
	const status = values.status as Status;
	if (status === 'open' && street === null) {
		throw new InvalidBrewery('An open brewery is on the map, so it needs its street address.');
	}
	if (website !== null && !isWebAddress(website)) {
		throw new InvalidBrewery(
			'Enter its website as a full address, starting with https:// or http://.'
		);
	}
	return {
		name,
		status,
		street,
		city,
		latitude: coordinate(values.latitude),
		longitude: coordinate(values.longitude),
		website,
		phone: optional(values.phone),
		year_opened: year(values.year_opened),
		has_food: values.has_food,
		dog_friendly: values.dog_friendly,
		kid_friendly: values.kid_friendly,
		description: optional(values.description)
	};
}

/** A field's text without the spaces around it, or null if that leaves nothing */
function optional(text: string): string | null {
	return text.trim() || null;
}

// The site links to a brewery's website, so it must be a web address, never a javascript: one.
function isWebAddress(text: string): boolean {
	const protocol = URL.parse(text)?.protocol;
	return protocol === 'https:' || protocol === 'http:';
}

function year(text: string): number | null {
	const value = optional(text);
	if (value === null) return null;
	const thisYear = new Date().getFullYear();
	if (!/^\d{4}$/.test(value) || Number(value) < FIRST_YEAR_OPENED || Number(value) > thisYear) {
		throw new InvalidBrewery(`Enter the year it opened, from ${FIRST_YEAR_OPENED} to ${thisYear}.`);
	}
	return Number(value);
}

function coordinate(text: string): number | null {
	const value = optional(text);
	if (value === null) return null;
	const number = Number(value);
	if (!Number.isFinite(number)) {
		throw new InvalidBrewery('Enter its map position as numbers, such as 39.96 and -83.');
	}
	return number;
}

/** Where a brewery is: its street address, map position and county, known in full or not at all */
type Place =
	| { street: string; latitude: number; longitude: number; county: string }
	| { street: null; latitude: null; longitude: null; county: null };

/**
 * Where the form puts a brewery, new or `stored`. A map position entered in the form is used as it
 * is, with the geocoder finding its county, so a brewery the geocoder can't find, or misplaces, can
 * still go on the map. Otherwise the geocoder finds the street address: for a new brewery, a
 * changed address, or a map position cleared from the form. A brewery whose address and map
 * position are unchanged stays where it was.
 */
async function place(
	fields: Fields,
	stored: Brewery | undefined,
	geocoder: Geocoder
): Promise<Place> {
	const { street, city, latitude, longitude } = fields;
	if ((latitude === null) !== (longitude === null)) {
		throw new InvalidBrewery(
			'Enter both the latitude and the longitude of its map position, or neither.'
		);
	}
	const moved =
		latitude !== (stored?.latitude ?? null) || longitude !== (stored?.longitude ?? null);
	if (street === null) {
		// Clearing the street takes a brewery off the map, with the map position still in the form.
		if (moved && latitude !== null) {
			throw new InvalidBrewery('A brewery on the map needs its street address.');
		}
		return { street, latitude: null, longitude: null, county: null };
	}
	if (latitude !== null && longitude !== null) {
		if (moved) {
			const county = await geocoder.countyAt(latitude, longitude);
			if (!county) throw new InvalidBrewery("That map position isn't in Ohio.");
			return { street, latitude, longitude, county };
		}
		if (stored?.county && street === stored.street && city === stored.city) {
			return { street, latitude, longitude, county: stored.county };
		}
	}
	const found = await geocoder.locate(`${street}, ${city}, OH`);
	if (!found) {
		throw new InvalidBrewery(
			"The Census geocoder can't find that address in Ohio. Check it, or enter its map position yourself."
		);
	}
	return { street, ...found };
}

/**
 * The change the form makes to a brewery's image: a new one, which the browser has shrunk to a
 * JPEG (BreweryForm.svelte); none, to remove it; or nothing, to keep the one it has.
 */
async function imageChange(data: FormData) {
	const file = data.get('image');
	const remove = data.has('remove_image');
	if (file instanceof File && file.size > 0) {
		if (remove) throw new InvalidBrewery('Choose a new image or remove the current one, not both.');
		if (file.type !== 'image/jpeg') throw new InvalidBrewery('The image must be a JPEG.');
		return { image: Buffer.from(await file.arrayBuffer()), image_type: file.type };
	}
	return remove ? { image: null, image_type: null } : undefined;
}
