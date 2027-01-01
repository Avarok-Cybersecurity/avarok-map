# avarok-map

Every Avarok project on one page, by category. The image is generated from
[`data/portfolio.json`](data/portfolio.json), and that file is collected from
the projects themselves: their repositories, READMEs and package registries.

![The Avarok portfolio](out/avarok-map.png)

**Status:** ✓ launched (published on a registry, deployed or released) ·
⟳ launched and under active development (a commit within 14 days of the newest
commit in the portfolio) · ◷ pending.

## How it works

```
city.yaml ──────────────┐
  (curated, sourced)    ├─ build-city ─▶ data/portfolio.json, data/projects.json,
data/collected.json ────┤                data/jsonld/<id>.json, data/sites/<id>.json,
data/dependencies.json ─┘                data/footers/<id>.md, llms.txt,
                                         out/avarok-map.svg, out/avarok-map.png
  (collected live: versions, releases, commits, logos)
```

1. **[`city.yaml`](city.yaml)** is the one hand-written file ([schema](schema/city.schema.json)).
   Per project it holds the id, name, repo, category, display order, an optional
   status override, a one-line headline with its source, and the packages the
   project replaces. A figure such as "15.8×" must appear in the file it cites,
   at the commit it cites, or the build fails.
2. **`npm run collect`** reads GitHub, crates.io, npm, PyPI and Docker Hub into
   `data/collected.json`: descriptions, sites, newest releases, head commits,
   registry versions (accepted only when the package names the same repository),
   logos and palettes from `assets/`, and the figures in every cited file.
3. **`npm run count-dependencies`** counts, for every published project that replaces
   something, our dependencies and the replaced package's the same way into
   `data/dependencies.json`: every other package that reaches the user's machine, all
   levels, run-time and build-time, default features, x86_64 Linux. What is
   compiled or bundled into a Python wheel or an npm package counts too, and where
   nobody publishes all of it the total is marked as a lower bound. No downloaded code is run.
4. **`npm run build-city`** generates every other file from those. Nothing
   generated is edited by hand: `npm run build-city -- --check` fails CI when a
   generated file differs from what city.yaml produces.

Everything is deterministic. No wall-clock time is recorded, `as_of` is the
newest commit date among the sources, and `generated_from` lists the commit each
repository was read at. Rendering uses resvg with the bundled
[Inter](fonts/OFL-Inter.txt) fonts and no system fonts.

| Command | What it does |
|---|---|
| `npm run collect` | Live collection into `data/collected.json` (set `GITHUB_TOKEN` for the API rate limit) |
| `npm run collect:record` | The same, saving every answer under `fixtures/http/` |
| `npm run collect:replay` | Offline collection from those fixtures |
| `npm run count-dependencies` | `data/dependencies.json` (`-- --only a,b` for some projects, `-- --package crates.io:name@1.2.3` to print one count) |
| `npm run build-city` | Every generated file from city.yaml + the two data files (`-- --check` to verify only) |
| `CITY_SYNC_DIR=<empty dir> npm run build-city -- --sync-repos --dry-run` | What the mirror pull requests would change (`--apply` to open them, `--only a,b` to limit) |
| `npm test` | Schema, figure sourcing, parsing, status rules, sanitising, determinism, geometry, contrast |

`data/projects.json` ([schema](schema/projects.schema.json)) is the public subset other sites serve.
`data/jsonld/<id>.json` is each project's schema.org description (`SoftwareApplication` and `Product`,
with what it replaces as `isSimilarTo`) for its site to embed, and [`llms.txt`](llms.txt) is the whole
list as plain Markdown for language models.

`data/sites/<id>.json` is each project's site input (identity, design, what it replaces, packages and
the more-software network), and `data/footers/<id>.md` its README footer. `npm run build-city --
--sync-repos --dry-run` shows what would change in each project repository; `--apply` opens one
signed pull request per repository with `.avarok/site.json` and the footer. Only repositories whose
README already carries the footer, or whose project has a site design, take part. The author's
profile links in the footer are read from their career file at collection time.

## Updates

- **Daily** ([`collect.yml`](.github/workflows/collect.yml)): collects, counts dependencies, rebuilds, tests and commits whatever changed, through the GitHub API so the commit is signed.
- **On every push and pull request** ([`ci.yml`](.github/workflows/ci.yml)): `build-city --check` and the tests.

## Adding or changing a project

Edit `city.yaml`, run `npm run collect`, `npm run count-dependencies` and `npm run build-city`, and open a
pull request. See [coordination/COORDINATION.md](coordination/COORDINATION.md).

## Licence

MIT OR Apache-2.0, at your option. Inter is under the SIL Open Font Licence 1.1
([fonts/OFL-Inter.txt](fonts/OFL-Inter.txt)). Project names and logos belong to
their projects.
