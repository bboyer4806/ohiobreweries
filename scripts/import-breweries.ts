// Imports Ohio's breweries from Open Brewery DB into the database at DATABASE_URL, then prints how
// many it added and each one it skipped, with why (AGENTS.md, "Brewery import"). Node runs it from
// its TypeScript: `npm run import-breweries`.
import * as census from '#lib/server/census.ts';
import { db } from '#lib/server/db.ts';
import { formatReport, importBreweries } from '#lib/server/import-breweries.ts';
import { fetchOhioBreweries } from '#lib/server/openbrewerydb.ts';
import { migrate } from '#lib/server/schema.ts';

const sql = db();
try {
	await migrate(sql);
	console.log(
		'Importing Ohio breweries from Open Brewery DB. Locating the new ones can take a minute.'
	);
	const report = await importBreweries(sql, await fetchOhioBreweries(), census);
	console.log(formatReport(report));
} finally {
	await sql.end();
}
