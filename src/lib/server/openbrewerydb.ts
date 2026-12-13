// Open Brewery DB (https://www.openbrewerydb.org), a free, public list of breweries.

/** A brewery as Open Brewery DB lists it: the fields the import uses */
export interface OpenBreweryDbEntry {
	id: string;
	name: string;
	brewery_type: string;
	street: string | null;
	city: string;
	postal_code: string;
	latitude: number | null;
	longitude: number | null;
	phone: string | null;
	website_url: string | null;
}

const ohioBreweries = 'https://api.openbrewerydb.org/v1/breweries?by_state=ohio';
// The most breweries the API gives in one page.
const pageSize = 200;

/** Every Ohio brewery Open Brewery DB lists */
export async function fetchOhioBreweries(): Promise<OpenBreweryDbEntry[]> {
	const entries: OpenBreweryDbEntry[] = [];
	for (let page = 1; ; page++) {
		const url = `${ohioBreweries}&per_page=${pageSize}&page=${page}`;
		const response = await fetch(url);
		if (!response.ok) throw new Error(`Open Brewery DB answered ${response.status} to ${url}`);
		const batch = (await response.json()) as OpenBreweryDbEntry[];
		entries.push(...batch);
		if (batch.length < pageSize) return entries;
	}
}
