import type { Status } from '#lib/breweries.ts';
import { db } from '#lib/server/db.ts';
import type { PageServerLoad } from './$types';

// Every brewery, whatever its status, by name. The page searches them in the browser.
export const load: PageServerLoad = async () => {
	const breweries = await db()<{ id: number; name: string; city: string; status: Status }[]>`
		select id, name, city, status from breweries order by name, city, id
	`;
	return { breweries: [...breweries] };
};
