# Ohio Breweries

The Ohio Breweries website, a SvelteKit 3 app (Svelte 5, TypeScript) with a Postgres database. It
runs at https://ohiobreweries.dev.boyersoftware.com. So far it has the site's layout and look, a
home page with a map of Ohio that pins every open brewery and shows a card for each, a Breweries
page that lists them, to search, filter and sort, a Blog page that lists the published blog posts,
with a page for each, a Contact page with a form for messages to the site owner, which doesn't send
them yet, a health page, its breweries' records with an import that loads them from public data,
and an admin area that only the site owner can sign in to, with Google, where they add, edit and
close breweries, and write, preview, publish and delete blog posts.

## Development

Use Node 24, matching CI and Docker; `package.json` declares a minimum of 22.18, the first Node that
runs TypeScript files without a flag, as it runs the brewery import.

The app reads its database's address from `DATABASE_URL` and won't start without it. Point it at a
Postgres of your own, such as one in Docker:

```sh
docker run -d --name ohiobreweries-db -e POSTGRES_PASSWORD=postgres -p 5432:5432 postgres:18
export DATABASE_URL=postgres://postgres:postgres@localhost:5432/postgres
```

It won't start without the admin sign-in's settings either ("Admin sign-in"). To run it without
signing in, any values do. To sign in, use a Google OAuth client whose redirect URIs include
`http://localhost:5173/admin/login/google/callback`, and your own Google account:

```sh
export GOOGLE_CLIENT_ID=dev GOOGLE_CLIENT_SECRET=dev ADMIN_EMAIL=you@example.com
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

- Each page is its own route. `src/routes/+page.svelte` is the home page: the map ("The map").
  `src/routes/breweries/+page.svelte` is the Breweries page ("The breweries list").
  `src/routes/blog/+page.svelte` is the Blog page, and `src/routes/blog/[id=id]/+page.svelte` each
  post's ("The blog"). `src/routes/contact/+page.svelte` is the Contact page ("The contact page").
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
  It blocks inline event handlers too, which Svelte renders on the server for an image's `onload`
  and `onerror`, so a component listens for those with an attachment instead, as
  `src/lib/BreweryImage.svelte` does.
- `src/lib/server/db.ts` holds the connection to the database: `db()` returns the `sql` tag of
  [postgres.js](https://github.com/porsager/postgres). It connects on the first query, and throws if
  `DATABASE_URL` isn't set. `src/hooks.server.ts` calls it when the app starts, and brings the
  schema up to date, so the app refuses to start without its database.
- `src/lib/server/schema.ts` is the database's schema, as the steps that build it. `migrate()`
  applies the steps a database doesn't have yet and records them in `schema_migrations`. The app
  runs it when it starts, and so does the brewery import. To change the schema, add a step at the
  end; never change one that has shipped, or databases set up before and after would differ.
- `breweries` holds each brewery: name, street, city, county, map position (`latitude`,
  `longitude`), website, phone, year opened, the `has_food`, `dog_friendly` and `kid_friendly`
  flags, status (`open`, `closed` or `coming soon`), a short `description`, and an optional image,
  stored in the row with its media type and its hash (`image_hash`), which Postgres works out from
  the image when it changes. Its region is its county's: `counties` puts each of Ohio's
  88 counties in one of five regions, which are Ohio EPA's five districts. An open brewery has its
  full location (street, county and map position), as the map shows it; one coming soon may not
  have an address yet.
- `src/lib/breweries.ts` is what the server and the pages in the browser share about breweries:
  their statuses and the names the site gives them, Ohio's regions, the map's and the list's
  breweries (`MapBrewery`, `ListBrewery`), `howLongOpen()`, `imageUrl()`, `initials()`, and
  admin's form's fields.
- `posts` holds the blog's posts: title, body, written in Markdown, status (`draft` or
  `published`), publish date (`published_on`), and an optional cover image, stored in the row with
  its media type and its hash (`cover_hash`), which Postgres works out from the image when it
  changes. A published post has its date and its body. `src/lib/posts.ts` is what the server and the
  pages in the browser share about them.
- `src/params.ts` holds the routes' parameter matchers: `[id=id]` matches a row's id and gives it
  to the route as a number.
- `/healthz` is the health page: it answers 200 with "Database connected" once the database answers
  a query, and fails if it doesn't. Dokku checks it before it switches traffic to a new version
  (`app.json`), and the deploy checks it after.

## The map

The home page's map (`src/lib/BreweryMap.svelte`) shows Ohio and nothing around it, with a pin for
each open brewery at its map position, or a group of them where pins would overlap, and the card of
the brewery or group picked ("Cards").

- It draws Ohio from the US Census Bureau's boundary of the state, rather than map tiles, so it
  needs nothing from another host. `src/lib/ohio-boundary.ts` is that boundary, Ohio's mainland and
  its Lake Erie islands, from the Census Bureau's cartographic boundary file of the states,
  `cb_2025_us_state_500k`. `src/lib/ohio-map.ts` draws it, and places each brewery, with the
  Mercator projection, as Google Maps does.
- d3-zoom zooms and pans the map: with the mouse wheel, by dragging, by pinching, and with its + and
  − buttons. It zooms from all of Ohio to 16 times as wide, and pans no further than the map's
  edges, so Ohio never leaves it.
- The pins are in a layer over the map that moves with it but undoes its scale, so they keep their
  size, and drags, pinches, the wheel, clicks and the mouse go through them to the map. The map
  finds the marker under a click or the mouse itself, counting a quarter rem past its edge
  (`REACH`), so a pin takes clicks and taps 1.5rem across, the least WCAG asks of a target. Each
  marker is a button too, for the keyboard. The map clips them with `overflow: clip`: the browser
  would scroll a box that's `hidden` to show a marker off the map that has the focus, moving the
  whole map inside it.
- Pins that would overlap combine into one group, which shows how many breweries it holds
  (`src/lib/pin-groups.ts`). Markers keep their size, so which would overlap depends on the zoom,
  and on how wide the map is on the page, which only the browser knows: markers show once the page
  starts there. There's a level of groups for each quarter of a doubling of the zoom, each combining
  the markers of the level closer in wherever they'd overlap, so no two markers ever overlap, and
  zooming in splits groups into smaller groups, then single pins. At 16 times as wide, breweries
  less than about a kilometer apart on a phone, or half that on a computer, still group.
- Clicking or tapping a group zooms in on it, to the map's middle: twice as far, or as far as it
  takes to split it. A click that moves the mouse a few pixels still counts.
- The map is as wide as the page, but no taller than the window less what's above it, so all of
  Ohio shows at once.

### Cards

A brewery's card (`src/lib/BreweryCard.svelte`) shows it at a glance: its image, name and city, how
long it's been open (`howLongOpen()`: this year less the year it opened, which the server works
out), an icon for each of food, dogs and kids that it welcomes (`src/lib/BreweryOffers.svelte`),
and links to its website and to directions in Google Maps, to its name and address. The links open
in a new tab, so the map stays as it was.

- Hovering a pin with the mouse opens its card. It stays open while the mouse is over the pin, the
  card, or the box the two span, on its way to the card's links, and moving away closes it.
- Clicking or tapping a pin, or pressing its button, opens its card until it's closed: with its
  Close button, Escape, or a click or tap anywhere else.
- A group that no zoom splits, such as breweries at one address, opens a card listing its
  breweries, by name, instead of zooming in.
- The card sits just past its marker: below it on the map's top half and above it on the bottom
  half, centered on it but sliding along to stay inside the map, and scrolling if it's taller than
  the room there. The map fits the window, so the card is on the screen. It moves with its marker,
  and hides while the marker is off the map or in a group.
- From the keyboard, the card takes the focus, with the map moved to the marker if it was off the
  map. Escape and Close give the focus back to the marker.
- The home page loads every open brewery's card with the page (`MapBrewery`), so a card opens at
  once. A brewery's image comes at `imageUrl()`, with its `image_hash` column, so the page doesn't
  hash every image each time it loads.
- A brewery's image is a 5rem square (`src/lib/BreweryImage.svelte`), whatever's in it. A brewery
  without an image, or whose image fails to load, shows its initials there instead (`initials()`),
  in foam on copper, as its pin is, so it looks finished, and nothing moves as one takes the
  other's place. The breweries list shows it too. A page rendered on the server can show an image
  that fails before the page starts in the browser, so the square checks for one then. The browser
  loads an image only once it's near the screen, so the list loads only the images it shows.

## The breweries list

The Breweries page, `/breweries`, lists every open brewery, each at a glance
(`src/lib/BreweryList.svelte`): its image, name, city and region, how long it's been open, an icon
for each of food, dogs and kids that it welcomes, and a link to its website, in a new tab. It uses
the card's image square, icons and `howLongOpen()`.

- It searches by name or city, filters to breweries that have food, are dog friendly, are kid
  friendly, are in a region, or have been open at least or at most so many years, and sorts by
  name, city, newest or oldest. The filters combine, the count shown follows them, and Clear
  filters clears the search and every filter, keeping the order. A brewery whose age isn't known is
  in no range of years, and last when sorted by age.
- The page loads every open brewery once, and searches, filters and sorts them itself
  (`src/lib/brewery-list.ts`), so its load doesn't read the page's address, and a change shows at
  once, without loading the breweries again.
- The page's address keeps its view, so a view can be shared or bookmarked, and the server renders
  it: `search`, `region`, `food`, `dogs` and `kids` (`yes`), `min_years`, `max_years`, and `sort`
  (`city`, `newest` or `oldest`). It has only what differs from every brewery by name, so the plain
  address is that view. A value the list doesn't know, such as a region Ohio doesn't have, is left
  out.
- Each change takes the place of the page's address (`goto()` with `replace`), rather than adding to
  the history, so Back leaves the page. The view is the page's own state, rather than read back from
  the address, which is a moment behind it: typing ahead of the address would lose letters. Any
  other way to an address, such as the header's Breweries link or Back, shows what that address
  asks for (`afterNavigate`).
- `goto()` is a navigation, so SvelteKit's route announcer reads the page's title out after the
  first change, as it does on going to any page.

## Brewery import

`npm run import-breweries` (`scripts/import-breweries.ts`) adds the Ohio breweries that
[Open Brewery DB](https://www.openbrewerydb.org) lists and the database at `DATABASE_URL` doesn't
have yet. It then prints how many it added and each one it skipped, with why. The
[Census geocoder](https://geocoding.geo.census.gov) finds each new brewery's county, and its map
position when Open Brewery DB has none, so the import needs to reach `api.openbrewerydb.org` and
`geocoding.geo.census.gov`. On the server, run it as root:
`dokku run ohiobreweries npm run import-breweries`.

- It skips contract brewers, proprietors and bars, which don't brew at a place of their own; an
  open brewery with no street address, or one the geocoder can't place in Ohio; and any brewery it
  added before, so running it again adds no duplicates and never changes a brewery edited since.
  Breweries in planning come in as coming soon, and closed ones as closed.
- It knows the breweries it added by their Open Brewery DB id, which a brewery added in admin
  doesn't have. If Open Brewery DB later lists one of those, the import adds it a second time.
- It stops at an Open Brewery DB type it has no rule for. The API also lists taprooms, beer gardens
  and cideries, none in Ohio so far, so a new kind of entry gets a decision instead of a guess: add
  it to `types` in `src/lib/server/import-breweries.ts`.
- Open Brewery DB is its only source for now. TTB keeps its list of brewers private, and Ohio
  publishes its liquor permits only through a lookup page.
- Node runs it from its TypeScript, so the Docker image has `scripts/` and `src/lib/server/` too,
  and `tsconfig.json` allows only TypeScript that Node can run by erasing the types.

## Admin sign-in

Admin is every page under `/admin`, and only the site owner can sign in to it, with Google, as
Meals does (bboyer4806/meals). `/admin` itself links to each part of the site the owner manages:
breweries ("Managing breweries") and blog posts ("Writing blog posts").

- `src/hooks.server.ts` sends a browser that isn't signed in from any admin route to the login
  page, `/admin/login`. It checks the route rather than the address, and covers form actions and
  endpoints, which a layout's load wouldn't. A remote function's request doesn't come from an admin
  route, so one that admin uses must check `signedIn` itself.
- The hook also marks every admin answer, redirects included, `no-store`. A browser reuses the pages
  and redirects it kept when going Back, so a kept one could show an admin page after signing out,
  or send the browser back and forth between admin and the login page.
- Sign in with Google (`/admin/login/google`) starts OAuth's code flow with PKCE
  (`src/lib/server/google.ts`). Google sends the browser back to `/admin/login/google/callback`,
  which signs it in only for the account in `ADMIN_EMAIL`, with its address verified by Google.
  Anything else goes back to the login page, which says why.
- A sign-in lasts 30 days from the last visit to admin (`src/lib/server/admin-sign-in.ts`).
  `admin_sessions` keeps a hash of each browser's token and the account it signed in with, so
  changing `ADMIN_EMAIL` ends that account's sign-ins. Sign out (`/admin/logout`) ends every
  sign-in, in every browser, and goes back to the home page.
- `src/lib/server/settings.ts` reads `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` and `ADMIN_EMAIL`
  when the app starts, and the app refuses to start without one.

## Managing breweries

`/admin/breweries` lists every brewery, whatever its status, and searches them by name or city as
the owner types. Each links to its own page, `/admin/breweries/[id]`, whose form edits every field
and stays on the page after saving. `/admin/breweries/new` adds one with the same form
(`src/lib/BreweryForm.svelte`), then goes on to the new brewery's page.
`src/lib/server/brewery-form.ts` checks the form and saves it, and a form it can't save comes back
with what to fix.

- Closing a brewery is setting its status to closed. The public map and breweries list show only
  open breweries. There's no deleting a brewery: the import would add an imported one back.
- The Census geocoder finds a brewery's map position and county from its street address when it's
  added, when its address changes, and when its map position is cleared from the form, so the app
  needs to reach `geocoding.geo.census.gov` too. A map position entered in the form is used as it
  is, with the geocoder finding its county, for an address the geocoder can't find or misplaces.
- The browser shrinks an image to a JPEG of at most 1000 pixels on its longest side before sending
  it (`src/lib/images.ts`), under 300 KB for a detailed photo: on the server, adapter-node takes
  requests of up to 512 KB (`BODY_SIZE_LIMIT`). The server takes only JPEGs.
- `/breweries/[id]/image` is a brewery's image, for anyone: admin's form, and the map card and the
  list. Pages ask for it at `imageUrl()`, whose hash, `image_hash`, changes with the image, so a
  page shows a new image without a reload. It's `no-cache` with that hash as its ETag
  (`imageResponse()` in `src/lib/server/image-response.ts`, as the blog's covers are), so a browser
  checks each time it shows the image, and SvelteKit answers with a 304 while it hasn't changed.
- No page is built ahead of time: each reads the database when it's asked for, so a saved change
  shows on the site at once, without a deploy.
- A form that stays on its page after saving, as the brewery form does, saves with
  `update({ reset: false })`: Svelte removes the fields' default values once the page starts, so
  SvelteKit's reset after saving would empty them. A `<select>` takes its value from the select's
  `value`, not each option's `selected`, which Chromium can let move the selection when a save
  fails.

## Writing blog posts

`/admin/blog` lists every post, drafts included, newest first. `/admin/blog/new` writes one, then
goes on to the new post's page, `/admin/blog/[id]`, which edits it with the same form
(`src/lib/PostForm.svelte`) and stays on the page after saving, as the brewery form does.
`src/lib/server/post-form.ts` checks the form and saves it.

- A new post is a draft, which is only in admin. The blog shows only published posts, under their
  publish dates ("The blog").
- Publishing a post without a publish date gives it today's, in Ohio. A published post needs its
  body, and its date can't be later than today: there's no scheduling, so a post is on the blog as
  soon as it's published. Set back to a draft, a post keeps its date.
- Preview, `/admin/blog/[id]/preview`, shows a post as it was last saved, drafts included, as the
  blog shows it: with `src/lib/BlogPost.svelte`, as the blog's post pages do.
- `src/lib/server/markdown.ts` makes a post's Markdown into HTML with markdown-it. Its defaults show
  HTML written in a post as text, and make links only of addresses that can't run code. An image
  in the body shows only if it's on the site, as the Content Security Policy allows.
- A post's cover image is shrunk in the browser as a brewery's image is. `/admin/blog/[id]/cover`
  serves it, for admin's form and preview only, as no draft's cover may be public: the blog has its
  own address for published posts' covers ("The blog").
- Delete post, on a post's page, asks to be sure first, then deletes it for good
  (`/admin/blog/[id]/delete`).

## The blog

The Blog page, `/blog`, lists the published posts, newest first: by publish date, and the last
added first on the same day. Each shows at a glance: its cover, title and date, and an excerpt,
the start of its paragraphs' words as plain text, up to 160 characters (`excerpt()` in
`src/lib/server/markdown.ts`). Its title links to the post, and the link covers its card, so the
cover takes clicks too.

- It lists 10 posts a page. Once there are more, older ones are a page further on, `/blog?page=2`
  and on, with Newer posts and Older posts links between the pages. A page the blog doesn't have,
  such as `?page=0` or one past the last, isn't found.
- Each post has its own page, `/blog/[id]`, which shows it as admin's preview does: with
  `src/lib/BlogPost.svelte`, and its body made HTML by `renderMarkdown()`. A draft's isn't found.
  Posts are addressed by id, as in admin, so a post's address stays the same when its title
  changes.
- `/blog/[id]/cover` is a published post's cover image, for anyone, served as a brewery's image is
  (`imageResponse()`): pages ask for it at `blogCoverUrl()`, with its `cover_hash` column, and a
  browser checks each time it shows it, so a post set back to a draft takes its cover with it. A
  draft's cover is only admin's.
- The list shows every cover in one shape, cropped to fit, so the cards line up. A post's page
  shows all of it.

## The contact page

The Contact page, `/contact`, has a form for a visitor or a brewery to send the site owner a
message: their name, their email address and the message.

- It doesn't send messages yet: how they'll reach the site owner isn't settled, so it's a
  placeholder for now. The page says so above the form (`notSendingYet` in `src/lib/contact.ts`),
  and a message that passes the checks comes back with that note, as a 503, in place of a thank-you,
  with what was entered. A spam check comes with the sending.
- The browser flags a missing field or a badly formed email address before it sends the form: each
  field is `required`, and the email's is `type="email"`. It marks every field it flags
  (`:user-invalid`), and moves the focus to the first.
- The server checks the form again (`checkMessage()` in `src/lib/server/contact-form.ts`), for what
  gets past the browser, such as a field of only spaces, and a form it can't send comes back with
  what to fix and what was entered. A well-formed email address is what HTML says it is, for the
  server as for the browser: `name@localhost` is one, and `name@example..com` isn't.
- The form works without JavaScript too. With it, its button waits for the server's answer, so a
  second click doesn't send the message twice.

## Deploy

`.github/workflows/deploy.yml` deploys to Dokku on the server, as the other projects under
dev.boyersoftware.com do (bboyer4806/dev). The deploy key can't set up the app's ports, its
database or its settings, so those are set up once on the server, as root:

```sh
dokku plugin:install https://github.com/dokku/dokku-postgres.git --name postgres   # if not installed yet
dokku apps:create ohiobreweries
dokku ports:set ohiobreweries http:80:3000 https:443:3000
dokku postgres:create ohiobreweries --image-version 18
dokku postgres:link ohiobreweries ohiobreweries   # sets the app's DATABASE_URL
dokku config:set ohiobreweries GOOGLE_CLIENT_ID='<client ID>' \
  GOOGLE_CLIENT_SECRET='<client secret>' ADMIN_EMAIL='<your Google email>'
```

The admin sign-in's OAuth client is set up once in
[Google Cloud Console](https://console.cloud.google.com), as Meals' is:

1. Create a project.
2. Set up the OAuth consent screen: External, app name "Ohio Breweries", scopes `openid` and
   `email`, publishing status "In production".
3. Create an OAuth client ID of type "Web application" with these redirect URIs:
   - `https://ohiobreweries.dev.boyersoftware.com/admin/login/google/callback`
   - `http://localhost:5173/admin/login/google/callback`

The app sets up its own tables when it starts. Load the breweries into them as root too ("Brewery
import").

CI's database is Postgres 18 too, so the tests run on the same major as the site.

## Tests

Tests are `tests/e2e/*.e2e.ts`, run by Playwright against the production build. The app can
finish starting after a page's `load` event, so a test that clicks something JavaScript handles,
such as the Menu button, first waits for SvelteKit's route announcer, which appears once it has:
`await expect(page.locator('#svelte-announcer')).toBeAttached()`, or `started()` in
`tests/e2e/fixtures.ts`.

`breweries.e2e.ts` uses the database directly. Each of its tests rolls back what it adds, so it
leaves no rows behind (`inRolledBackTransaction()` in `tests/e2e/fixtures.ts`). The import's tests
give it Open Brewery DB entries and a stand-in for the Census geocoder, and the tests of admin's
form give it forms and a stand-in too, so they don't need the network. `posts.e2e.ts` does the same
for blog posts: their schema, admin's form for them, and their Markdown, as HTML and as the blog's
excerpts.

`admin.e2e.ts` can't sign in to Google, so it writes sign-ins straight into the database
(`signIn()` in `tests/e2e/fixtures.ts`), as Meals' tests do, and runs Google's way back to the site
with a stand-in for Google's token endpoint. Signing out ends every sign-in, so every test that
signs in shares a lock that keeps them from running at the same time. `playwright.config.ts` gives
the app and the tests stand-in Google settings.

`admin-breweries.e2e.ts` uses admin's brewery pages, signed in, and deletes the breweries it adds,
whose names start with "Admin Test". The site's server finds addresses with the real Census
geocoder, so these tests never change where a brewery is; `breweries.e2e.ts` tests that.
`admin-blog.e2e.ts` uses admin's blog pages the same way, and deletes the posts it adds, whose
titles start with "Admin Test".

`blog.e2e.ts` adds the posts the blog lists straight into the database, whose titles start with
"Blog Test", and deletes them after. The blog would list the posts admin's tests publish too, so
`admin-blog.e2e.ts` and `blog.e2e.ts` share a lock, `posts`. The blog lists any other posts in the
database as well, so its tests publish theirs today, the latest a post can be, which makes them
the newest, and work out from the database how many pages to expect. It checks what each entry
shows, the order, each post's page, that drafts and their covers stay out of sight, how a cover is
cached, and paging, with 10 posts of its own and with 11.

`home.e2e.ts` adds the breweries it pins straight into the database, and deletes them after. Admin's
list and the breweries list count every brewery, and the map pins every open one, so `home.e2e.ts`,
`admin-breweries.e2e.ts` and `brewery-list.e2e.ts` share a lock, `breweries`.
Pins that would overlap group, so each test pins its breweries where no other brewery is for miles,
and finds its markers by where they are, as other breweries can make groups of the same size. It
pinches the map with touches sent through Chromium's DevTools protocol, as Playwright's touchscreen
only taps, and checks that markers never overlap on a made-up Ohio of 300 breweries. It opens cards
with the mouse, taps and the keyboard, and checks that a card is next to its pin and on the screen
for pins near each of the map's edges, on a computer and on a phone. It checks that a brewery's
initials take the place of an image it doesn't have, or of one that fails to load, which it makes
happen by holding back the image's request and then failing it, without anything moving. Markers
take no pointer events, so the tests move the mouse and tap at a marker's place rather than on its
button.

`brewery-list.e2e.ts` adds the breweries it lists straight into the database, whose names start
with "List Test", and deletes them after. The list has any other breweries in the database too, so
its tests search for theirs. It checks what each entry shows, each order, the filters together
with the count and Clear filters, and the view in the page's address: rendered by the server
without JavaScript, kept as the view changes, and shown again by Back.

`contact.e2e.ts` checks that the browser flags the Contact form's missing fields and badly formed
email addresses, and sends nothing, that the server takes the same email addresses as the browser,
and that a form comes back with what to fix, or, once it passes the checks, with the note that the
form isn't sending yet, keeping what was entered, with JavaScript and without.

Tests that use the database get it from the `sql` fixture (`tests/e2e/fixtures.ts`): the app's own
connection, which the test files a worker runs share, so it's closed when the worker finishes.

## Workflow

A push to `main` deploys, including documentation-only changes. Pull requests run checks only.
Update this file alongside changes to the commands or conventions it describes. `CLAUDE.md`
imports this shared guidance.
