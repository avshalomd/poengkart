# Poengkart

[![test](https://github.com/avshalomd/poengkart/actions/workflows/test.yml/badge.svg)](https://github.com/avshalomd/poengkart/actions/workflows/test.yml)

**https://poengkart.no**

Admission thresholds (*poenggrenser*) for Norwegian upper secondary schools,
on a map and as a ranked list. A threshold is the points of the last applicant
who got a place (grade average × 10): what it took to get in, not what the
school requires. 288 schools in the twelve counties that publish the figures,
released them on request or once printed them, 2012–2026, in Norwegian and
English. It is for pupils choosing where to apply, their parents, and the
school counsellors who plan each pupil's programmes and schools with them.
There are no accounts: everything a reader enters stays in their browser. The
one exception is an invited view for counsellors, *Rådgiver*, with a chat that
reads the database, the admission rules and the counties' own pages ([docs/radgiver.md](docs/radgiver.md)).

The map also carries 87 private schools in the same counties, as hollow rings.
They run their own intake and publish almost no thresholds, so each has an
information page instead: what admission is based on, where and when to apply,
the school fee, the programmes and pupil counts, and applicant counts where
they were published. They are not in the forecast.

![The map of southern and central Norway with Bryne vidaregåande skule open: its photo, figures, trend and every programme](docs/map.png)

![A school: photo, your chance of a place at the next intake, the trend, and every programme with its own figure](docs/school.png)

Type in your grade average (*karaktersnitt*, 1–6; the thresholds are in
points, the average × 10) and every school and programme is coloured by your
estimated chance of a place at the next intake: green likely, amber possible,
red unlikely. Say where you live and the chance counts the applicants who go
before you: residents of a school's intake area in Akershus, Trøndelag and
Vestland, and a county's own residents everywhere. The chance comes from a model fitted on the whole history and backtested year by
year (Telemark's and Vestfold's schools from a separate fit on each county's own figures;
Agder and Nordland, whose figures stop in 2021, carry no forecast);
[docs/model.md](docs/model.md) explains it and the
[technical report](https://poengkart.no/report) is the full
write-up. Press + on a programme to build your list of wishes (*ønsker*, the
ten a vigo application allows) and copy it out, or use the calculator to work
out the average from your grades. Search finds any school (⌘K or `/`), Kart ⇄
Liste swaps the map for a sortable table (*Nær et sted* sorts it by distance
from a town), every county has a page listing its schools and their newest
figures (`/akershus`), every open school has its own shareable page with its
whole record year by year (`/akershus/asker`; old `#s=Fylke/Skolenavn` links
still open), and settings hold language, theme,
text size, the Vg2–Vg3 rows, a colour-blind palette and whether schools with
no recent figures are shown (hidden by default). *Send tilbakemelding* in help
sends the view you had open with your report, never a picture.

## Run locally

```bash
npm install
npm run dev
```

Opens on http://localhost:8123, or on `$PORT` when it is set. `npm run build`
writes the deployable site to `web/dist`. Every county (`/akershus`) and every
school (`/akershus/asker`) has its own page, prerendered at build time from
`web/public/data/schools.json` as plain HTML with schema.org data, each school
with its own share card under `/og/`; all of them are in `/sitemap.xml`, and
`/llms.txt` describes the site for AI assistants. Links of the old
`#s=Fylke/Skole` form still open. To rebuild the dataset from the county
source documents in `sources/` (Python 3.9 or later):

```bash
python3 -m venv .venv && .venv/bin/pip install -r tools/requirements.txt
.venv/bin/python3 tools/refresh.py
```

The share card in that pipeline first runs `npm run build`, then photographs
the app and so needs Playwright (`pip install playwright && playwright install
chromium-headless-shell`); without it the last capture in `tools/og-panel.png`
is reused. A missing `sources/` is restored from the public mirror with
`tools/sources_r2.py fetch`, verified against `sources/manifest.json`.

`npm test` runs the unit tests (Vitest, two projects: happy-dom and node —
the node project runs the prerender, sitemap and share-card modules with no
DOM at all; coverage thresholds 80 % for statements, functions and lines,
65 % for branches), `npm run e2e` the browser suite (Playwright: boot,
permalinks, filters, points, wishes, the list, settings, the calculator,
feedback, routes, a phone, axe, and the figure invariants) in Chromium,
`npm run e2e:webkit` the same tests in Safari's engine, `npm run
e2e:screens` a walk over every screen at ten sizes, and
`.venv/bin/python3 -m pytest` the dataset checks. `npm run typecheck` runs
`tsc --noEmit`; there is no `astro check` (the project pins TypeScript 7,
which `@astrojs/check` does not support), so the build is the check for
`.astro` files and endpoints. `npm run lint` runs oxlint
([docs/guardrails.md](docs/guardrails.md) has every check and what it is
for). GitHub Actions runs them all, plus the build,
on every push to `main` and on every pull request.

Once a week `.github/workflows/maintenance.yml` looks for what those do not:
tests that do not always pass, unused code, pages that got heavier, docs that
name files that are gone, and crashes, found by a reader who clicks at random
(`web/fuzz/monkey.spec.ts`). It writes what it finds into one issue labelled
`maintenance`, and `routines/maintenance.md` says what is done about it.

Production is deployed with the Vercel CLI from `main` (`vercel deploy
--prod`), by hand or through the live workflow below; `tools/live/deploy.sh`
then checks that https://poengkart.no serves `main`'s `schools.json`.

## Keeping it current

The live watch (`tools/live/`, run by `.github/workflows/live.yml` daily, and
hourly on weekdays from 1 July to 20 August while the intake rounds run) reads
each publishing county's page and keeps any new document in `sources/`
exactly as served, then reprocesses the dataset and opens a `live/*` pull
request. Small corrections whose checks all pass may merge themselves when
the repository variable `LIVE_AUTOMERGE` is `true`; anything else, and every
new school year, waits for the owner. vilbli.no blocks GitHub's runners, so
Rogaland, Innlandet and Trøndelag are fetched by a cloud routine instead
(`routines/live-vilbli.md`). [sources/README.md](sources/README.md#live-captures)
has the details.

## The data

`web/public/data/schools.json` is what the app reads. `data/` has the same as SQLite
and CSV: `samples` is every cell with its county, inntak and Grep code,
`forecasts` the model's expected threshold, spread and fill probability per
programme (`held_out` marks Telemark's and Vestfold's, which the backtest never scores), and
`model-backtest.csv` every walk-forward forecast behind the accuracy claims. The data is published under
[NLOD 2.0](https://data.norge.no/nlod/no/2.0); the code is MIT. `data/regelverk.json`
holds admission rules from Lovdata's free download (api.lovdata.no, also NLOD 2.0).

Each (school, programme, year) cell is one of:

| | |
|---|---|
| a number | the threshold: the last admitted applicant's points |
| `0` | filled, but the last admitted had no registered points, so everyone with points got in; the counties print this as its own state |
| `open` | no waitlist; everyone qualified was admitted (**not** zero) |
| `F` | filled on *fortrinnsrett*, a statutory priority right; no threshold |
| `D` | admission by documentation (IB, elite sport); no threshold |
| `U` | discontinued that year |

Finnmark, Troms and Østfold do not publish thresholds; the county
select lists them as *(ingen data)*. Agder and Nordland do not publish them
either, but once printed them, so their schools carry that history and no
forecast.

Where a county's own document is lost, older years are read from a copy
printed elsewhere (a newspaper fact box, a thesis appendix, docplayer.me's
text of the county's PDF) and the app says so beside those years;
[sources/README.md](sources/README.md) lists every copy and what it states.

| County | Format | Years | Inntak |
|---|---|---|---|
| Agder | counsellor-meeting slides from the intake office (2020–2021; Aust-Agder 2016–2017, selected offers); history only | 2016–2017, 2020–2021 | not stated |
| [Akershus](https://afk.no/tjenester/skole-og-opplaring/opplaring-i-skole/soke-skoleplass/poenggrenser.222835.aspx) | HTML tables; 2024 and 2026 as Excel, released under an FOI request; 2012–2015 Vg1 studiespesialisering (2015 from a newspaper copy) | 2012–2015, 2024–2026 | 1. and 2. (FOI years: 2. only; 2012–2015: 1.) |
| [Buskerud](https://bfk.no/tjenester/skole-og-opplaring/opplaring-i-skole/soke-skoleplass/) | HTML matrix; 2012–2014 from the county's statistics booklets (scanned tables, transcribed) | 2012–2014, 2024–2025 | 2012–2014: 1.; later: not stated |
| [Innlandet](https://www.vilbli.no/nb/innlandet/a/poengsum-og-karakterer-6) | PDF matrix; 2020–2022 released under an FOI request; 2012–2018 Hedmark's rolling tables (docplayer text) | 2012–2018, 2020–2026 | 2. |
| Møre og Romsdal | Excel extract from the county's Power BI dashboard, released on request | 2012–2026 | 2. |
| Nordland | the county's statistics books (2013–2015 on an 800-point scale; 2019–2021 the lowest admitted, no fill state); history only | 2013–2015, 2019–2021 | 2013–2015: 2.; 2019–2021: not stated |
| [Oslo](https://www.oslo.kommune.no/skole-og-utdanning/videregaende-skole/soke-videregaende-skole/poengtabeller-for-videregaende-skoler-i-oslo/) | HTML + PDF, oldest years via school-site and Wayback PDFs; 2012, 2013 and 2016 from copies (a thesis, two newspapers) | 2012–2026 | 1. |
| [Rogaland](https://www.vilbli.no/nb/rogaland/a/poengsum-og-karakterer-6) | PDF; 2015 from the county's school portal (Wayback), 2012 from a newspaper copy | 2012, 2015, 2018–2026 | 2. (2012: 1.; 2015: not stated) |
| Telemark | Excel extract released on request: the lowest points of the admitted for every programme, no fill state, so not comparable: outside the model, forecast from its own figures alone with the error measured on its own years | 2024–2026 | not stated |
| [Trøndelag](https://www.vilbli.no/nb/trondelag/a/poengsum-og-karakterer-6) | PDF, per intake region; 2024 Trondheim only (image PDF, transcribed) | 2024–2026 | 2. |
| Vestfold | Excel extract released on request: the lowest points of the admitted for every programme area, Vg1–Vg3, no fill state, so not comparable: outside the model, forecast from its own figures alone; the county asks that the figures be read as a guide only | 2024–2026 | not stated |
| [Vestland](https://www.vestlandfylke.no/utdanning-og-karriere/elev/soknad-inntak/nedre_poenggrense/) | PDF | 2020–2026 | 1. and 3. |
| ↳ Hordaland, pre-merger | PDF: press releases via the Wayback Machine (1.), the county's full table (3.); 2014–2015 from newspaper copies | 2014–2019 | 1. and 3. |
| ↳ Sogn og Fjordane, pre-merger | PDF | 2018–2019 | 1. |

Schools come from the national register ([NSR](https://data-nsr.udir.no/)),
geocoded through [Kartverket](https://ws.geonorge.no/adresser/v1/) where the
register has no coordinates. Map tiles by [CARTO](https://carto.com/) and
[OpenStreetMap](https://www.openstreetmap.org/).

## Notes

- **Inntak are not comparable.** Counties publish different rounds (1., 2. or
  3.) and thresholds fall between them, so every figure carries its inntak and
  the app warns when a view mixes them.
- **Photos** come from [Wikimedia Commons](https://commons.wikimedia.org)
  under the licence shown on each image, or from the school's own site with
  credit. Each was checked to show that school and no identifiable pupils;
  schools without one get a small location map. If you hold the rights to a
  photo and want it removed, open an issue.
- **Citing.** [CITATION.cff](CITATION.cff) gives the technical report's title,
  author and version, and GitHub's *Cite this repository* reads it.
- **Unofficial project.** Figures may contain parsing errors; check the
  county's own pages before making decisions.
- **Privacy.** No accounts and no cookies: the grade average and the wishes
  are kept only in the reader's browser, a location is used once and not
  sent on, and visits are counted by Vercel Web Analytics.
- More detail: [docs/data-notes.md](docs/data-notes.md) on who publishes, why
  the history is uneven and how the documents are parsed;
  [docs/programme-categories.md](docs/programme-categories.md) on how
  programmes map to the national *utdanningsprogram*;
  [docs/feedback-loop.md](docs/feedback-loop.md) on how reports from readers
  are handled; [docs/performance.md](docs/performance.md) on what a first
  visit downloads; [docs/roadmap.md](docs/roadmap.md) for open work;
  [CONTEXT.md](CONTEXT.md) for the project's fixed vocabulary.
