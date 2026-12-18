import type postgres from 'postgres';

/**
 * The database's schema, as the steps that build it, in order. migrate() applies the ones a
 * database doesn't have yet. To change the schema, add a step at the end: a step that has run on
 * the site's database never changes, or databases set up before and after the change would differ.
 */
const steps = [
	// OBW-3: breweries, and Ohio's counties, which give each brewery its region.
	`
	-- Ohio's 88 counties and the region each is in. The regions are Ohio EPA's five districts, with
	-- the counties their offices serve (https://epa.ohio.gov/about/districts/district-offices).
	create table counties (
		name text primary key,
		region text not null
			check (region in ('Northeast', 'Northwest', 'Central', 'Southwest', 'Southeast'))
	);

	insert into counties (name, region)
	select unnest(array['Delaware', 'Fairfield', 'Fayette', 'Franklin', 'Knox', 'Licking', 'Madison',
		'Morrow', 'Pickaway', 'Union']), 'Central'
	union all
	select unnest(array['Ashtabula', 'Carroll', 'Columbiana', 'Cuyahoga', 'Geauga', 'Holmes', 'Lake',
		'Lorain', 'Mahoning', 'Medina', 'Portage', 'Stark', 'Summit', 'Trumbull', 'Wayne']), 'Northeast'
	union all
	select unnest(array['Allen', 'Ashland', 'Auglaize', 'Crawford', 'Defiance', 'Erie', 'Fulton',
		'Hancock', 'Hardin', 'Henry', 'Huron', 'Lucas', 'Marion', 'Mercer', 'Ottawa', 'Paulding',
		'Putnam', 'Richland', 'Sandusky', 'Seneca', 'Van Wert', 'Williams', 'Wood',
		'Wyandot']), 'Northwest'
	union all
	select unnest(array['Adams', 'Athens', 'Belmont', 'Coshocton', 'Gallia', 'Guernsey', 'Harrison',
		'Hocking', 'Jackson', 'Jefferson', 'Lawrence', 'Meigs', 'Monroe', 'Morgan', 'Muskingum',
		'Noble', 'Perry', 'Pike', 'Ross', 'Scioto', 'Tuscarawas', 'Vinton', 'Washington']), 'Southeast'
	union all
	select unnest(array['Brown', 'Butler', 'Champaign', 'Clark', 'Clermont', 'Clinton', 'Darke',
		'Greene', 'Hamilton', 'Highland', 'Logan', 'Miami', 'Montgomery', 'Preble', 'Shelby',
		'Warren']), 'Southwest';

	-- A brewery's region is its county's.
	create table breweries (
		id integer primary key generated always as identity,
		name text not null,
		street text,
		city text not null,
		county text references counties,
		latitude double precision,
		longitude double precision,
		website text,
		phone text,
		year_opened integer,
		has_food boolean not null default false,
		dog_friendly boolean not null default false,
		kid_friendly boolean not null default false,
		status text not null check (status in ('open', 'closed', 'coming soon')),
		description text,
		-- The image itself, and its media type, such as image/jpeg.
		image bytea,
		image_type text,
		-- The Open Brewery DB entry the import added it from, so running the import again skips it.
		openbrewerydb_id uuid unique,
		-- Its location, the street, county and map position, is known in full or not at all. An open
		-- brewery is on the map, so it needs one; one coming soon may not have an address yet.
		check (num_nulls(street, county, latitude, longitude) in (0, 4)),
		check (status <> 'open' or street is not null),
		check ((image is null) = (image_type is null))
	);
	`,
	// OBW-4: the owner's sign-ins to admin (admin-sign-in.ts).
	`
	-- One row for each browser signed in, found by the SHA-256 hash of the token in its cookie. The
	-- Google account it signed in with is kept, so changing ADMIN_EMAIL ends that account's sign-ins.
	create table admin_sessions (
		token_hash bytea primary key,
		email text not null,
		expires_at timestamptz not null
	);
	`,
	// OBW-6: blog posts, which the owner writes in admin (post-form.ts).
	`
	-- A draft is only in admin. The blog shows published posts, under their publish dates, so a
	-- published post has its date and its body.
	create table posts (
		id integer primary key generated always as identity,
		title text not null,
		-- Markdown (markdown.ts)
		body text not null,
		status text not null check (status in ('draft', 'published')),
		published_on date,
		-- The cover image itself, and its media type, such as image/jpeg.
		cover bytea,
		cover_type text,
		check (status = 'draft' or (published_on is not null and body <> '')),
		check ((cover is null) = (cover_type is null))
	);
	`,
	// OBW-9: each brewery's image hash, for the home page's map cards (imageUrl()).
	`
	-- Postgres works it out when the image changes, rather than for every image each time the home
	-- page loads. Null when there's no image.
	alter table breweries add column image_hash text generated always as (md5(image)) stored;
	`,
	// OBW-12: each post's cover hash, for the blog's list (blogCoverUrl()).
	`
	-- Postgres works it out when the cover changes, rather than for every cover each time the
	-- blog's list loads. Null when there's no cover.
	alter table posts add column cover_hash text generated always as (md5(cover)) stored;
	`
];

/**
 * Brings the database's schema up to date: applies the steps it doesn't have yet, in order, in one
 * transaction, and records each in schema_migrations. The app runs it when it starts, and so does
 * the brewery import. A lock keeps two processes from applying the steps at once.
 */
export async function migrate(sql: postgres.Sql): Promise<void> {
	await sql.begin(async (tx) => {
		// The lock's key is any number nothing else locks with.
		await tx`select pg_advisory_xact_lock(1)`;
		// Without this, Postgres sends a notice that schema_migrations already exists, and postgres.js
		// prints it, on every start but the first.
		await tx`set local client_min_messages = warning`;
		await tx`
			create table if not exists schema_migrations (
				version integer primary key,
				applied_at timestamptz not null default now()
			)
		`;
		const applied = (await tx`select version from schema_migrations`).length;
		for (const [index, step] of steps.entries()) {
			if (index < applied) continue;
			await tx.unsafe(step).simple();
			await tx`insert into schema_migrations (version) values (${index + 1})`;
		}
	});
}
