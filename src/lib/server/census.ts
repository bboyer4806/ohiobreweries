// The US Census Bureau's geocoder (https://geocoding.geo.census.gov), which says where an address
// is and which county a point is in. It's free and needs no key.

const geographies = 'https://geocoding.geo.census.gov/geocoder/geographies';
// Today's address ranges and county boundaries, with only the counties in each answer.
const options = 'benchmark=Public_AR_Current&vintage=Current_Current&layers=Counties&format=json';
// Ohio's state code in the Census's codes.
const ohio = '39';

/** A place in Ohio: its map position and its county */
export interface Location {
	latitude: number;
	longitude: number;
	county: string;
}

/** Finds where breweries are: this module's functions, or a stand-in in tests */
export interface Geocoder {
	locate(address: string): Promise<Location | null>;
	countyAt(latitude: number, longitude: number): Promise<string | null>;
}

// The counties a place is in. A point outside the US has none, not even an empty list.
interface Geographies {
	Counties?: { BASENAME: string; STATE: string }[];
}

interface AddressMatch {
	coordinates: { x: number; y: number };
	geographies: Geographies;
}

/** Where an Ohio address is, or null if the geocoder can't find it in Ohio */
export async function locate(address: string): Promise<Location | null> {
	const { result } = await get<{ result: { addressMatches: AddressMatch[] } }>(
		`${geographies}/onelineaddress?address=${encodeURIComponent(address)}&${options}`
	);
	const match = result.addressMatches[0];
	const county = match && ohioCounty(match.geographies);
	return county ? { latitude: match.coordinates.y, longitude: match.coordinates.x, county } : null;
}

/** The Ohio county a point is in, or null if it's outside Ohio */
export async function countyAt(latitude: number, longitude: number): Promise<string | null> {
	const { result } = await get<{ result: { geographies: Geographies } }>(
		`${geographies}/coordinates?x=${longitude}&y=${latitude}&${options}`
	);
	return ohioCounty(result.geographies);
}

function ohioCounty({ Counties }: Geographies): string | null {
	const county = Counties?.[0];
	return county?.STATE === ohio ? county.BASENAME : null;
}

async function get<T>(url: string): Promise<T> {
	const response = await fetch(url);
	if (!response.ok) throw new Error(`The Census geocoder answered ${response.status} to ${url}`);
	return (await response.json()) as T;
}
