# city.avarok.net

A Cloudflare Worker that collects download, star, dependent and release
statistics for the projects in `data/projects.json`, keeps their history in D1,
and serves them as a read-only JSON API and a page.

- **What is tracked** comes only from avarok-map's `data/projects.json` at the
  commit named by `AVAROK_MAP_REF` in `wrangler.base.json`; the Worker keeps no
  list of its own. Category titles, accents and logos come from
  `data/portfolio.json` at the same commit.
- **Collection** runs every 15 minutes as a Cron Trigger. Each run does the
  tasks that are due, within the free plan's 50 subrequests and 50 D1 queries,
  so a full pass takes a few runs. Sources: crates.io, npm, pypistats.org, PyPI,
  Docker Hub and the GitHub API. npm and PyPI publish no dependents API, so
  dependents there are shown as not available.
- **Docker Hub** reports only a running pull total; daily pulls are the
  difference between collections on successive days, and appear once two
  complete days exist.
- **D1 is the only copy** of the history (`migrations/`).

## API

All GET (or HEAD), with an ETag, `Cache-Control`, and CORS for GET and HEAD.
Rate limited per address.

| Path | What |
|---|---|
| `/api/city` | Everything the page draws |
| `/api/latest` | Latest figures per project, with each figure's source and age |
| `/api/projects/{id}/series` | Daily history for one project |
| `/api/health` | When the data was last rebuilt |

## The page

`public/` holds the page; `npm run build` writes `dist/`, rendering the author
link and structured data from `data/portfolio.json`. The charts are hand-drawn
SVG with a table behind each. The font is Bricolage Grotesque, served from
`public/fonts/` under the SIL Open Font License (`public/fonts/OFL.txt`).

The first view costs the same however many projects there are. The build writes
the style sheets and `start.js` into the page, and a Brotli copy beside it that
`src/page.mjs` serves (the page is `no-transform`, so Cloudflare does not
compress it). The data and the other modules are asked for after the first paint,
and drawn section by section, one step per task (`schedule.js`). The skyline, the
table and the roads are laid out only when they come near the screen.

## Develop

```sh
npm ci
npm test                 # Node 20
npm run build
```

`.github/workflows/worker.yml` tests every change, measures the page with
Lighthouse (each category must reach 99 on mobile and desktop) over a city of
twice today's projects, and on `main`
creates the D1 database if needed, applies migrations, deploys and measures the
live page. Deploys happen only there.

`.github/workflows/follow.yml` keeps `AVAROK_MAP_REF` on main's data: daily
after Collect, and whenever `data/projects.json` or `data/portfolio.json`
changes on main, it takes the newest commit that changed them. If the files at
that commit pass `scripts/follow-main.mjs` (the Worker's own parsers) and
`npm test`, it moves the pin to that full SHA, fast-forwards main and runs
worker.yml for that commit. If they do not, the pin stays and the run fails.

An optional Worker secret, `GITHUB_TOKEN`, raises GitHub's limit for
unauthenticated requests and adds the stargazer lists (the date of each star),
which GitHub serves only to a signed-in request. Without it no Authorization
header is sent, and star counts come from each repository's own record.

Each run gives one source at most four tasks, so a source's requests spread
across the day. A source that answers with a rate limit (429, or a 403 that
says so) gets no more requests that run, and none until the time it named in
`Retry-After` or `X-RateLimit-Reset`, when the refused tasks are due again. A
refusal keeps the last value collected. The page says in one sentence how many
values are waiting and how old the ones shown are; the tasks and their errors
are in `/api/city` under `sources`.
