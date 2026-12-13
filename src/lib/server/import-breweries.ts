import type postgres from 'postgres';
import type { Location } from './census.ts';
import type { OpenBreweryDbEntry } from './openbrewerydb.ts';

/** Finds where breweries are: the Census geocoder (census.ts), or a stand-in in tests */
export interface Geocoder {
	locate(address: string): Promise<Location | null>;
	countyAt(latitude: number, longitude: number): Promise<string | null>;
}

/** What an import did: how many breweries it added, and the ones it skipped, with why */
export interface ImportReport {
	added: number;
	skipped: { name: string; city: string; reason: string }[];
}

// The status a brewery of each Open Brewery DB type comes in with, or why one is skipped. Open
// Brewery DB has other types, none in Ohio so far. The import stops at one of those, so it gets a
// decision instead of a guess.
const types: Record<string, { status: 'open' | 'closed' | 'coming soon' } | { skip: string }> = {
	micro: { status: 'open' },
	nano: { status: 'open' },
	brewpub: { status: 'open' },
	regional: { status: 'open' },
	large: { status: 'open' },
	planning: { status: 'coming soon' },
	closed: { status: 'closed' },
	contract: { skip: 'a contract brewer, which brews at another brewery' },
	proprietor: { skip: 'a proprietor, which brews at another brewery' },
	bar: { skip: "a bar, which doesn't brew" }
};

/**
 * Adds the breweries in Open Brewery DB's Ohio list that the database doesn't have yet, and reports
 * what it added and what it skipped. It skips a brewery it added before, so running it again never
 * adds a brewery twice or changes one edited since. The geocoder finds each new brewery's county,
 * and its map position when Open Brewery DB doesn't have one.
 */
export async function importBreweries(
	sql: postgres.ISql,
	entries: OpenBreweryDbEntry[],
	geocoder: Geocoder
): Promise<ImportReport> {
	const rows = await sql<{ id: string }[]>`
		select openbrewerydb_id as id from breweries where openbrewerydb_id is not null
	`;
	const imported = new Set(rows.map((row) => row.id));
	const report: ImportReport = { added: 0, skipped: [] };
	for (const entry of entries) {
		const skip = imported.has(entry.id) ? 'already imported' : await add(sql, entry, geocoder);
		if (skip) report.skipped.push({ name: entry.name, city: entry.city, reason: skip });
		else report.added++;
	}
	return report;
}

/** Adds an Open Brewery DB entry as a brewery, or returns why it skipped it */
async function add(
	sql: postgres.ISql,
	entry: OpenBreweryDbEntry,
	geocoder: Geocoder
): Promise<string | undefined> {
	const type = types[entry.brewery_type];
	if (!type) {
		throw new Error(
			`The import has no rule for Open Brewery DB's type "${entry.brewery_type}" (${entry.name})`
		);
	}
	if ('skip' in type) return type.skip;

	let location: (Location & { street: string }) | undefined;
	if (entry.street === null) {
		// One coming soon may not have an address yet, but an open brewery is on the map.
		if (type.status === 'open') return 'no street address';
	} else if (entry.latitude === null || entry.longitude === null) {
		const found = await geocoder.locate(`${entry.street}, ${entry.city}, OH ${entry.postal_code}`);
		if (!found) return "the Census geocoder can't find its address";
		location = { street: entry.street, ...found };
	} else {
		const county = await geocoder.countyAt(entry.latitude, entry.longitude);
		if (!county) return 'its coordinates are outside Ohio';
		location = {
			street: entry.street,
			latitude: entry.latitude,
			longitude: entry.longitude,
			county
		};
	}

	await sql`
		insert into breweries ${sql({
			name: entry.name,
			city: entry.city,
			...location,
			website: entry.website_url,
			phone: entry.phone,
			status: type.status,
			openbrewerydb_id: entry.id
		})}
	`;
}

/** The report as the import prints it: the counts, then each skipped brewery with why */
export function formatReport({ added, skipped }: ImportReport): string {
	const lines = [
		`Added ${breweries(added)}.`,
		`Skipped ${breweries(skipped.length)}${skipped.length ? ':' : '.'}`
	];
	for (const { name, city, reason } of skipped) lines.push(`- ${name} (${city}): ${reason}`);
	return lines.join('\n');
}

function breweries(count: number): string {
	return `${count} ${count === 1 ? 'brewery' : 'breweries'}`;
}
