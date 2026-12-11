import postgres from 'postgres';

let sql: postgres.Sql | undefined;

/**
 * The site's Postgres database, through postgres.js's `sql` tag. Its address is DATABASE_URL, which
 * Dokku sets on the server when the database is linked to the app (AGENTS.md, "Deploy"). It
 * connects on the first query, and reconnects if the database restarts. Throws if DATABASE_URL
 * isn't set, instead of letting postgres.js fall back to psql's environment variables and localhost.
 */
export function db(): postgres.Sql {
	sql ??= postgres(databaseUrl());
	return sql;
}

function databaseUrl(): string {
	const url = process.env.DATABASE_URL;
	if (!url) throw new Error('DATABASE_URL is not set');
	return url;
}
