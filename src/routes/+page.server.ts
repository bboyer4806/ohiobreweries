import { db } from '#lib/server/db.ts';
import type { PageServerLoad } from './$types';

// Every open brewery, for the map. Closed ones and those coming soon aren't on it. An open brewery
// always has its map position (AGENTS.md, "Code").
export const load: PageServerLoad = async () => {
	const breweries = await db()<{ id: number; name: string; latitude: number; longitude: number }[]>`
		select id, name, latitude, longitude from breweries where status = 'open' order by id
	`;
	return { breweries: [...breweries] };
};
