# Ohio Breweries

The Ohio Breweries website, a SvelteKit 3 app (Svelte 5, TypeScript) with a Postgres database. It
runs at https://ohiobreweries.dev.boyersoftware.com. So far it has the site's layout and look, a
placeholder home page and a health page.

## Development

Use Node 24, matching CI and Docker; `package.json` declares a minimum of 22.17.

The app reads its database's address from `DATABASE_URL` and won't start without it. Point it at a
Postgres of your own, such as one in Docker:

```sh
docker run -d --name ohiobreweries-db -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:18
export DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres
```

```sh
npm ci --ignore-scripts   # install
npm run dev               # dev server at http://localhost:5173
npm run build             # production build
```

## Checks before pushing

Run the checks from `.github/workflows/deploy.yml`, with `DATABASE_URL` set:

```sh
npm run check      # types
npm run test:e2e   # Playwright tests, including a production build
```

Fix regressions caused by your change; report unrelated baseline failures and blocked checks.
Install browser-test Chromium with `npx playwright install chromium`, or set `PW_CHROMIUM_PATH`
to an existing compatible Chromium (see `playwright.config.ts`).

## Code

- Each page is its own route. `src/routes/+page.svelte` is the home page, a placeholder for now.
- `src/routes/+layout.svelte` puts every page, error pages included, between the site's header and
  footer. The header (`src/lib/SiteHeader.svelte`) links to Home, Breweries, Blog and Contact (`/`,
  `/breweries`, `/blog`, `/contact`) and marks the current page's link with `aria-current="page"`.
  Narrower than 40rem, its links collapse behind a Menu button.
- `src/app.css` is the site's look: its palette (`--color-*`) and fonts (`--font-display`,
  `--font-body`) as CSS variables, and the base styles that apply them. Pages and the map use these
  variables rather than colors or fonts of their own. The fonts come from `@fontsource-variable`
  packages, so the site serves them itself.
- `vite.config.ts` sets a Content Security Policy that lets pages load only the site's own files. A
  page that loads anything from another host, such as a script, font or image, adds that host there.
- `src/lib/server/db.ts` holds the connection to the database: `db()` returns the `sql` tag of
  [postgres.js](https://github.com/porsager/postgres). It connects on the first query, and throws if
  `DATABASE_URL` isn't set. `src/hooks.server.ts` calls it when the app starts, so the app refuses
  to start without it.
- `/healthz` is the health page: it answers 200 with "Database connected" once the database answers
  a query, and fails if it doesn't. Dokku checks it before it switches traffic to a new version
  (`app.json`), and the deploy checks it after.

## Deploy

`.github/workflows/deploy.yml` deploys to Dokku on the server, as the other projects under
dev.boyersoftware.com do (bboyer4806/dev). The deploy key can't set up the app's ports or its
database, so those are set up once on the server, as root:

```sh
dokku plugin:install https://github.com/dokku/dokku-postgres.git --name postgres   # if not installed yet
dokku apps:create ohiobreweries
dokku ports:set ohiobreweries http:80:3000 https:443:3000
dokku postgres:create ohiobreweries --image-version 18
dokku postgres:link ohiobreweries ohiobreweries   # sets the app's DATABASE_URL
```

CI's database is Postgres 18 too, so the tests run on the same major as the site.

## Tests

Tests are `tests/e2e/*.e2e.ts`, run by Playwright against the production build. The app can
finish starting after a page's `load` event, so a test that clicks something JavaScript handles,
such as the Menu button, first waits for SvelteKit's route announcer, which appears once it has:
`await expect(page.locator('#svelte-announcer')).toBeAttached()`.

## Workflow

A push to `main` deploys, including documentation-only changes. Pull requests run checks only.
Update this file alongside changes to the commands or conventions it describes. `CLAUDE.md`
imports this shared guidance.
