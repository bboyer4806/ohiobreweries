import type postgres from 'postgres';
import { newBreweryForm, type BreweryFormValues } from '#lib/breweries.ts';
import {
	findBrewery,
	formValues,
	InvalidBrewery,
	saveBrewery
} from '#lib/server/brewery-form.ts';
import type { Geocoder, Location } from '#lib/server/census.ts';
import { formatReport, importBreweries } from '#lib/server/import-breweries.ts';
import type { OpenBreweryDbEntry } from '#lib/server/openbrewerydb.ts';
import { expect, test } from './fixtures.ts';

// These tests use the database directly, and each rolls its changes back.

/** Runs a test's queries in a transaction it then rolls back, so the test leaves no rows behind */
async function inRolledBackTransaction(
	sql: postgres.Sql,
	queries: (tx: postgres.TransactionSql) => Promise<void>
) {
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

test('a brewery holds every field the map, list and admin need', async ({ sql }) => {
	await inRolledBackTransaction(sql, async (tx) => {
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

test('an open brewery needs its location, but one coming soon may not have one yet', async ({
	sql
}) => {
	await inRolledBackTransaction(sql, async (tx) => {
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

test('the import adds breweries, reports why it skips any, and never adds one twice', async ({
	sql
}) => {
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

	await inRolledBackTransaction(sql, async (tx) => {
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

test('the import stops at an Open Brewery DB type it has no rule for', async ({ sql }) => {
	const garden = entry({ id: id(9), name: 'Garden Brewing', brewery_type: 'beergarden' });
	await expect(importBreweries(sql, [garden], geocoder)).rejects.toThrow(
		`The import has no rule for Open Brewery DB's type "beergarden" (Garden Brewing)`
	);
});

// Admin's form (brewery-form.ts). The pages' own tests are in admin-breweries.e2e.ts.

/**
 * Stands in for the Census geocoder as admin's form uses it: it finds two Columbus addresses, puts
 * every point west of the Ohio-Pennsylvania line in Franklin County, and notes what it's asked.
 */
function formGeocoder() {
	const addresses: Record<string, Location> = {
		'2 Main St, Columbus, OH': { latitude: 39.95, longitude: -82.99, county: 'Franklin' },
		'3 Main St, Columbus, OH': { latitude: 39.94, longitude: -82.98, county: 'Franklin' }
	};
	const asked: string[] = [];
	const geocoder: Geocoder = {
		locate: async (address) => {
			asked.push(address);
			return addresses[address] ?? null;
		},
		countyAt: async (latitude, longitude) => {
			asked.push(`${latitude}, ${longitude}`);
			return longitude < -80.52 ? 'Franklin' : null;
		}
	};
	return { geocoder, asked };
}

/** Admin's form as the browser sends it: an open Columbus brewery's, but for `values` */
function form(values: Partial<BreweryFormValues>, image?: File, removeImage = false): FormData {
	const data = new FormData();
	const filled = { ...newBreweryForm, name: 'Form Brewing', city: 'Columbus', ...values };
	for (const [name, value] of Object.entries(filled)) {
		if (typeof value === 'string') data.set(name, value);
		else if (value) data.set(name, 'on');
	}
	if (image) data.set('image', image);
	if (removeImage) data.set('remove_image', 'on');
	return data;
}

/** Saves a brewery with the form, new or stored, and returns its id */
async function save(
	tx: postgres.TransactionSql,
	id: number | undefined,
	values: Partial<BreweryFormValues>,
	geocoder: Geocoder
): Promise<number> {
	const stored = id === undefined ? undefined : await findBrewery(tx, id);
	const filled = form({ ...(stored && formValues(stored)), ...values });
	return saveBrewery(tx, stored, filled, geocoder);
}

/** Where a brewery is */
async function place(tx: postgres.TransactionSql, id: number) {
	const [row] = await tx`
		select street, latitude, longitude, county from breweries where id = ${id}
	`;
	return row;
}

test("admin's form puts a new brewery's pin at its address, or at a map position entered", async ({
	sql
}) => {
	await inRolledBackTransaction(sql, async (tx) => {
		const { geocoder, asked } = formGeocoder();
		const addressed = await save(tx, undefined, { street: ' 2 Main St ' }, geocoder);
		const placed = await save(
			tx,
			undefined,
			{ street: '9 Nowhere Rd', latitude: '40.1', longitude: '-83.1' },
			geocoder
		);
		const planned = await save(tx, undefined, { status: 'coming soon' }, geocoder);
		expect(asked).toEqual(['2 Main St, Columbus, OH', '40.1, -83.1']);
		expect(await place(tx, addressed)).toEqual({
			street: '2 Main St',
			latitude: 39.95,
			longitude: -82.99,
			county: 'Franklin'
		});
		expect(await place(tx, placed)).toEqual({
			street: '9 Nowhere Rd',
			latitude: 40.1,
			longitude: -83.1,
			county: 'Franklin'
		});
		// One coming soon may not have an address yet.
		expect(await place(tx, planned)).toEqual({
			street: null,
			latitude: null,
			longitude: null,
			county: null
		});
	});
});

test("an edit moves a brewery's pin only when its address or map position changes", async ({
	sql
}) => {
	await inRolledBackTransaction(sql, async (tx) => {
		const { geocoder, asked } = formGeocoder();
		const id = await save(tx, undefined, { street: '2 Main St' }, geocoder);
		const at2 = { street: '2 Main St', latitude: 39.95, longitude: -82.99, county: 'Franklin' };
		const at3 = { street: '3 Main St', latitude: 39.94, longitude: -82.98, county: 'Franklin' };
		asked.length = 0;

		// Other fields change without asking the geocoder.
		await save(tx, id, { description: 'Ales on Main Street.' }, geocoder);
		expect(asked).toEqual([]);
		expect(await place(tx, id)).toEqual(at2);

		// A new address moves the pin there, though the form still has the old map position.
		await save(tx, id, { street: '3 Main St' }, geocoder);
		expect(asked).toEqual(['3 Main St, Columbus, OH']);
		expect(await place(tx, id)).toEqual(at3);

		// A map position entered moves it there, and stays when the brewery is edited again.
		await save(tx, id, { latitude: '39.9', longitude: '-83.05' }, geocoder);
		await save(tx, id, { phone: '6145550100' }, geocoder);
		expect(await place(tx, id)).toEqual({ ...at3, latitude: 39.9, longitude: -83.05 });

		// Clearing the map position finds the address again.
		await save(tx, id, { latitude: '', longitude: '' }, geocoder);
		expect(await place(tx, id)).toEqual(at3);
		expect(asked).toEqual(['3 Main St, Columbus, OH', '39.9, -83.05', '3 Main St, Columbus, OH']);

		// Clearing the street takes it off the map, map position and all.
		await save(tx, id, { status: 'coming soon', street: '' }, geocoder);
		expect(await place(tx, id)).toEqual({
			street: null,
			latitude: null,
			longitude: null,
			county: null
		});
	});
});

/** Why saving the form fails */
async function problem(saving: Promise<number>): Promise<string> {
	try {
		await saving;
	} catch (error) {
		if (error instanceof InvalidBrewery) return error.message;
		throw error;
	}
	throw new Error('The form was saved');
}

test("admin's form says what to fix, and saves nothing, when it can't save a brewery", async ({
	sql
}) => {
	const thisYear = new Date().getFullYear();
	const website = 'Enter its website as a full address, starting with https:// or http://.';
	const year = `Enter the year it opened, from 1800 to ${thisYear}.`;
	const problems: [Partial<BreweryFormValues>, string][] = [
		[{ name: ' ' }, 'Enter its name.'],
		[{ city: '' }, 'Enter its city.'],
		[{ status: 'retired' }, 'Choose its status.'],
		[{ street: '' }, 'An open brewery is on the map, so it needs its street address.'],
		[{ website: 'javascript:alert(1)' }, website],
		[{ website: 'www.example.com' }, website],
		[{ year_opened: '1799' }, year],
		[{ year_opened: String(thisYear + 1) }, year],
		[{ year_opened: '20l4' }, year],
		[
			{ latitude: 'north', longitude: '-83' },
			'Enter its map position as numbers, such as 39.96 and -83.'
		],
		[
			{ latitude: '40.1' },
			'Enter both the latitude and the longitude of its map position, or neither.'
		],
		[{ latitude: '40.44', longitude: '-79.99' }, "That map position isn't in Ohio."],
		[
			{ street: '9 Nowhere Rd' },
			"The Census geocoder can't find that address in Ohio. Check it, or enter its map position yourself."
		],
		[
			{ status: 'coming soon', street: '', latitude: '40.1', longitude: '-83.1' },
			'A brewery on the map needs its street address.'
		]
	];
	const png = new File([Buffer.from('a png')], 'logo.png', { type: 'image/png' });
	const jpeg = new File([Buffer.from([0xff, 0xd8, 0xff])], 'photo.jpg', { type: 'image/jpeg' });
	await inRolledBackTransaction(sql, async (tx) => {
		const { geocoder } = formGeocoder();
		for (const [values, message] of problems) {
			const filled = form({ street: '2 Main St', ...values });
			const saving = saveBrewery(tx, undefined, filled, geocoder);
			expect(await problem(saving), JSON.stringify(values)).toBe(message);
		}
		expect(
			await problem(saveBrewery(tx, undefined, form({ street: '2 Main St' }, png), geocoder))
		).toBe('The image must be a JPEG.');
		expect(
			await problem(saveBrewery(tx, undefined, form({ street: '2 Main St' }, jpeg, true), geocoder))
		).toBe('Choose a new image or remove the current one, not both.');
		expect(await tx`select name from breweries where name = 'Form Brewing'`).toEqual([]);
	});
});
