import type { MapBrewery } from '#lib/breweries.ts';
import { db } from '#lib/server/db.ts';
import type { PageServerLoad } from './$types';

// Every open brewery, for the map and its cards. Closed ones and those coming soon aren't on it.
export const load: PageServerLoad = async () => {
	const breweries = await db()<MapBrewery[]>`
		select id, name, street, city, latitude, longitude, website,
			extract(year from current_date)::int - year_opened as years_open, has_food, dog_friendly,
			kid_friendly, image_hash
		from breweries
		where status = 'open'
		order by id
	`;
	return { breweries: [...breweries] };
};
