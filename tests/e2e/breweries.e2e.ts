import { expect, test } from '@playwright/test';
import type postgres from 'postgres';
import { db } from '#lib/server/db.ts';
import { formatReport, importBreweries, type Geocoder } from '#lib/server/import-breweries.ts';
import type { OpenBreweryDbEntry } from '#lib/server/openbrewerydb.ts';
import { migrate } from '#lib/server/schema.ts';

// These tests use the database directly, so they set up its schema themselves rather than count on
// the app having done it, and each rolls its changes back.
const sql = db();
test.beforeAll(() => migrate(sql));
test.afterAll(() => sql.end());

/** Runs a test's queries in a transaction it then rolls back, so the test leaves no rows behind */
async function inRolledBackTransaction(queries: (tx: postgres.TransactionSql) => Promise<void>) {
	const rollback = new Error('Rolled back');
	try {
		await sql.begin(async (tx) => {
			await queries(tx);
			throw rollback;
		});
	} catch (error) {
		if (error !== rollback) throw error;
	}
}

test('a brewery holds every field the map, list and admin need', async () => {
	await inRolledBackTransaction(async (tx) => {
		const brewery = {
			name: 'Test Brewing',
			street: '1 High St',
			city: 'Columbus',
			county: 'Franklin',
			latitude: 39.96,
			longitude: -83,
			website: 'https://test.example',
			phone: '6145550100',
			year_opened: 2014,
			has_food: true,
			dog_friendly: true,
			kid_friendly: true,
			status: 'open',
			description: 'Ales on High Street.',
			image: Buffer.from('an image'),
			image_type: 'image/png'
		};
		await tx`insert into breweries ${tx(brewery)}`;
		const rows = await tx`
			select breweries.*, counties.region
			from breweries join counties on counties.name = breweries.county
			where breweries.name = ${brewery.name}
		`;
		expect([...rows]).toEqual([
			{ ...brewery, id: expect.any(Number), openbrewerydb_id: null, region: 'Central' }
		]);
	});
});

test('an open brewery needs its location, but one coming soon may not have one yet', async () => {
	await inRolledBackTransaction(async (tx) => {
		await tx`
			insert into breweries (name, city, status) values ('Someday Brewing', 'Akron', 'coming soon')
		`;
		await expect(
			tx`insert into breweries (name, city, status) values ('Nowhere Brewing', 'Akron', 'open')`
		).rejects.toThrow('violates check constraint');
	});
});

// Stands in for the Census geocoder: it finds one address, and puts every point west of the
// Ohio-Pennsylvania line in Franklin County.
const geocoder: Geocoder = {
	locate: async (address) =>
		address === '2 Main St, Columbus, OH 43215'
			? { latitude: 39.95, longitude: -82.99, county: 'Franklin' }
			: null,
	countyAt: async (_latitude, longitude) => (longitude < -80.52 ? 'Franklin' : null)
};

/** An Open Brewery DB entry in Columbus, without an address or contact details unless given them */
function entry(
	fields: Pick<OpenBreweryDbEntry, 'id' | 'name' | 'brewery_type'> & Partial<OpenBreweryDbEntry>
): OpenBreweryDbEntry {
	return {
		street: null,
		city: 'Columbus',
		postal_code: '43215',
		latitude: null,
		longitude: null,
		phone: null,
		website_url: null,
		...fields
	};
}

const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;

test('the import adds breweries, reports why it skips any, and never adds one twice', async () => {
	const entries = [
		entry({
			id: id(1),
			name: 'Mapped Brewing',
			brewery_type: 'micro',
			street: '1 Main St',
			latitude: 39.96,
			longitude: -83,
			website_url: 'https://mapped.example',
			phone: '6145550101'
		}),
		entry({ id: id(2), name: 'Unmapped Brewing', brewery_type: 'brewpub', street: '2 Main St' }),
		entry({ id: id(3), name: 'Planned Brewing', brewery_type: 'planning' }),
		entry({
			id: id(4),
			name: 'Closed Brewing',
			brewery_type: 'closed',
			street: '4 Main St',
			latitude: 39.97,
			longitude: -83.01
		}),
		entry({ id: id(5), name: 'Contract Brewing', brewery_type: 'contract', street: '5 Main St' }),
		entry({ id: id(6), name: 'Streetless Brewing', brewery_type: 'micro' }),
		entry({ id: id(7), name: 'Lost Brewing', brewery_type: 'micro', street: '7 Nowhere Rd' }),
		entry({
			id: id(8),
			name: 'Pittsburgh Brewing',
			brewery_type: 'micro',
			street: '8 Main St',
			city: 'Pittsburgh',
			latitude: 40.44,
			longitude: -79.99
		})
	];

	await inRolledBackTransaction(async (tx) => {
		const imported = async () => [
			...(await tx`
				select b.name, b.street, b.city, b.county, c.region, b.latitude, b.longitude, b.website,
					b.phone, b.status
				from breweries b left join counties c on c.name = b.county
				where b.openbrewerydb_id = any(${entries.map((e) => e.id)}::uuid[])
				order by b.name
			`)
		];

		const first = await importBreweries(tx, entries, geocoder);
		expect(formatReport(first)).toBe(
			[
				'Added 4 breweries.',
				'Skipped 4 breweries:',
				'- Contract Brewing (Columbus): a contract brewer, which brews at another brewery',
				'- Streetless Brewing (Columbus): no street address',
				"- Lost Brewing (Columbus): the Census geocoder can't find its address",
				'- Pittsburgh Brewing (Pittsburgh): its coordinates are outside Ohio'
			].join('\n')
		);
		const rows = await imported();
		expect(rows).toEqual([
			{
				name: 'Closed Brewing',
				street: '4 Main St',
				city: 'Columbus',
				county: 'Franklin',
				region: 'Central',
				latitude: 39.97,
				longitude: -83.01,
				website: null,
				phone: null,
				status: 'closed'
			},
			{
				name: 'Mapped Brewing',
				street: '1 Main St',
				city: 'Columbus',
				county: 'Franklin',
				region: 'Central',
				latitude: 39.96,
				longitude: -83,
				website: 'https://mapped.example',
				phone: '6145550101',
				status: 'open'
			},
			{
				name: 'Planned Brewing',
				street: null,
				city: 'Columbus',
				county: null,
				region: null,
				latitude: null,
				longitude: null,
				website: null,
				phone: null,
				status: 'coming soon'
			},
			{
				name: 'Unmapped Brewing',
				street: '2 Main St',
				city: 'Columbus',
				county: 'Franklin',
				region: 'Central',
				latitude: 39.95,
				longitude: -82.99,
				website: null,
				phone: null,
				status: 'open'
			}
		]);

		// Running it again adds nothing and leaves the breweries it added as they were.
		const second = await importBreweries(tx, entries, geocoder);
		expect(second).toEqual({
			added: 0,
			skipped: [
				...entries
					.slice(0, 4)
					.map(({ name, city }) => ({ name, city, reason: 'already imported' })),
				...first.skipped
			]
		});
		expect(await imported()).toEqual(rows);
	});
});

test('the import stops at an Open Brewery DB type it has no rule for', async () => {
	const garden = entry({ id: id(9), name: 'Garden Brewing', brewery_type: 'beergarden' });
	await expect(importBreweries(sql, [garden], geocoder)).rejects.toThrow(
		`The import has no rule for Open Brewery DB's type "beergarden" (Garden Brewing)`
	);
});
