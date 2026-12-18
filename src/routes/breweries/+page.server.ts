import type { ListBrewery } from '#lib/breweries.ts';
import { db } from '#lib/server/db.ts';
import type { PageServerLoad } from './$types';

// Every open brewery, with its region, for the list. Closed ones and those coming soon aren't in
// it. The page searches, filters and sorts them itself, as its address asks, so this doesn't read
// the address, and changing the view doesn't load the breweries again.
export const load: PageServerLoad = async () => {
	const breweries = await db()<ListBrewery[]>`
		select b.id, b.name, b.city, c.region, b.website,
			extract(year from current_date)::int - b.year_opened as years_open, b.has_food,
			b.dog_friendly, b.kid_friendly, b.image_hash
		from breweries b join counties c on c.name = b.county
		where b.status = 'open'
	`;
	return { breweries: [...breweries] };
};
