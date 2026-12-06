# Private upper-secondary schools missing from the map (research, 5 Dec 2026)

The research behind the private schools' information pages. `tools/private_schools.py`
reads `private-vgs.csv`, `admission-research.json`, `udir-elevtall.csv` and `fees.json`
from here and writes `web/public/data/private.json`; nothing here reaches the model.

The copies in this folder carry no contact details: the schools' admission
contacts, e-mail addresses and the names of headteachers in quoted press text
were taken out («[e-mail]», «[name]») before the folder was published.

## Source

Udir's school register (NSR), pulled 5 Dec 2026:
`https://data-nsr.udir.no/v4/enheter` (all pages), filtered on
`ErVideregaaendeSkole && ErAktiv && ErPrivatskole`, then
`https://data-nsr.udir.no/v3/enhet/{orgnr}` for each unit (address, coordinates,
`PrivatskoleGodkjenning.Godkjenningslov`, Vg levels). That gives 145 units.

None of them is on the map. One map school was matched to a private school by
mistake: **Berg videregående skole** (Oslo, closed, last figures 2013) carried
Heltberg private gymnas's orgnr 974192020, website and Sognsveien 75B pin.
Fixed on this branch in `tools/geocode.py` (own pin at John Colletts allé 106,
own NSR unit 974590832); `schools.json` picks it up at the next
`tools/refresh.py`.

## private-vgs.csv

One row per NSR unit. `in_scope=1` (111 rows) are ordinary Vg1-Vg3 schools.
Out of scope (34): 26 approved under privatskoleloven kap. 6A (bible schools, art
and photo schools, forstudium, diving school), 4 international schools approved
under opplæringsloven § 22-1 (own curricula), 4 Norwegian schools abroad.

`category` is my own judgement from the name and what I know of the school. NSR
does not record the approval basis (religious, pedagogy, sport, etc.), so
`christian` with confidence `med`/`low` needs checking. Categories: christian 37,
other 26, sport 18 (NTG, Wang, toppidrettsgymnas), akademiet 16, pedagogy 14
(Steiner, Montessori).

## Admission data

Private schools run their own intake under their own inntaksreglement
(privatskoleforskrifta kap. 3). Applications go to the school or through vigo,
deadline usually 1 March. None of the schools checked publishes a poenggrense
or lowest admitted score, and web searches found none for any private school.

Five reglements read so far (columns `admission_*`): Kristelig gymnasium,
Hans Nielsen Hauge, Tyrifjord, Kvitsund, Akademiet Kristiansand. All rank by
karakterpoeng when oversubscribed, but after priority groups (staff children,
mission families, church members, local residents, own lower-secondary pupils)
and with bonus points (+3 to +10). Kvitsund ranks on first-half 10th-grade grades
when the diploma isn't ready. So a cutoff from a private school would not be
on quite the same scale as the county figures.

The only way to get actual cutoffs is to ask each school for the lowest
admitted points per programme and year. Not done; needs the owner's go-ahead.

Most school websites are outside the cloud network allowlist (`*.vgs.no` works).

## Scraping every school (scrape.py, extract.py)

Most school sites are blocked from the cloud, so run the crawl locally
(stdlib only, ~40 pages per school, about 30-60 min for all 111):

    python3 docs/research/private-schools/scrape.py --out ~/poengkart-private-raw
    python3 docs/research/private-schools/extract.py ~/poengkart-private-raw \
        --csv ~/poengkart-private-raw/admission-extract.csv \
        --excerpts ~/poengkart-private-raw/admission-excerpts.md

extract.py flags ranking signals (points, lottery, first come, tests, bonus
points, priority groups, cutoff wording), programmes named on the site, the
deadline, and quotes the "more applicants than places" passage for reading.
The flags are regex hits and noisy; the quoted passages are what to trust.
A test run from the cloud on the 20 `*.vgs.no` schools reached 12.

## Full sweep, 5 Dec 2026 (network opened, 6 research agents)

`admission-research.json`: one record per in-scope school (website, Vg1
programmes, application channel and deadline, ranking rule with priority groups
and bonus points, every published figure with quote and source, inntaksreglement
URL, admissions contact, confidence). `private-vgs.csv` carries a flat summary of
it plus an SSB snapshot (table 12608; private schools are only in it up to 2019).

- 103 of 111 still take Vg1 pupils. 8 don't: two adult Vg3 farm schools, Danielsen
  Intensivgymnas (single subjects), Rudolf Steiner Oslo (no vgs since 2014), Steiner
  Bærum and Hedemarken (vgs discontinued), Steiner Bergen (paused 2026/27),
  Steiner Trondheim (unclear). NSR still lists all as active.
- Ranking when oversubscribed: grades 40, grades plus sport assessment 24,
  documented need or eligibility only 24 (Blå Kors, Seiersborg, Signo, Krokeide,
  Briskeby and similar), test or audition 8, first come 3, unknown 4.
- No school publishes a poenggrense. Point-like figures found:
  Kristelig gymnasium ("snittet for søkere til Vg1 på førsteinntaket 4,6", year
  unstated), Skoleskipet Gann (2025 "snittet for elever ved inntak" 4,2 Elektro,
  4,5 TIF; cutoff or mean unclear), minimums Hoppensprett 38 and Haugesund TG 37,
  Wang Hamar "snitt på nesten 5.0" (ambiguous). Applicant counts for about 12
  schools (e.g. Tryggheim 662 Vg1 applicants for 2026/27, HNH 195 for 90 places).
- Not reachable from the cloud even with full access: web.archive.org,
  regjeringen.no, vilbli.no pages; a few school sites with bot walls were not bypassed.

The raw crawl and the agents' per-school notes are in the project files
(`private-schools/crawl-2026-12-05.tar.gz`).

## Second sweep, 5 Dec 2026 (local, 15 research agents and four harvests)

Run from a local session, where the school sites, the Wayback Machine and a
browser are reachable. Method and scripts:

- `fullcrawl.py`: every page and PDF of the 100 school sites (sitemaps, WordPress
  REST, link-following; 94 sites read, 5 dead domains, 1 refused). Its grep
  hits (raw page text, kept out of git) are in `~/poengkart-private-raw/`.
- `rendercrawl.py`: the same for sites that need JavaScript (headless browser).
- `wayback.py`: old versions of the school sites from the Wayback Machine
  (admission pages and front page once a year, news posts, PDFs).
- `udir_elevtall.py` -> `udir-elevtall.csv`: pupils per school, level and
  programme 2020-21..2025-26 from Udir's Statistikkportalen (4,363 rows, 105 of
  the 111 schools).
- Search agents with a tracked list (every school, three queries each), the
  National Library's newspaper archive (nb.no), county quality reports, the
  schools' brochures and parent-meeting slides, the owners' annual reports, the
  Christian schools' association (KFF) and NRK's regional stories.
- `merge_findings.py`: fetches every cited source once and merges a figure only
  when its quote is found there. `summarise.py`: gives each figure a
  `figure_class` and rewrites the summary columns of `private-vgs.csv`.

Result: **573 figures for 87 of the 111 schools**, each with quote and source.

| figure_class | figures | what it is |
|---|---|---|
| cutoff | 6 | lowest admitted, observed: Akademiet Drammen 2013 (54,80 points, studiespesialisering), Metis Bergen autumn 2026 (lowest and mean grade average per programme, five programmes) |
| cutoff_or_mean | 3 | "snittet for å komme inn" without saying which: Kristelig gymnasium 4,6 and "vanligvis 4,3-4,5", Akademiet Sandnes 2012 4,6 |
| mean | 15 | mean grades of admitted or enrolled pupils (Akademiet Drammen 2013 5,4; Gann 2025; Wang ~2016 4,1; Rogaland's 2009 quality report for Akademiet Sandnes, Lundeneset, Tryggheim, Gann) |
| requirement | 16 | minimums in the rules: NTG 4,0, Haugesund TG 37, Hoppensprett 38, Lundeneset 35 |
| applicants, waitlist | 235 | applicants (often with places) for 37 schools, some as yearly series (Lundeneset 2018/19-2026/27, KVT 2022-2026 per programme, Aglo 2011-2021) |
| places, pupils | 277 | places per programme or sport, pupils enrolled |
| statement, other | 21 | words without a number |

Nine schools have a point-like figure (cutoff, cutoff_or_mean or mean); for no
school is there a series of yearly cutoffs. The schools do not publish them:
the figures above come from a newspaper's first-intake story, a parent-meeting
slide deck, a brochure and a county report. Private schools are absent from
vilbli.no, from the counties' poenggrense tables, from Udir's applicant
statistics (county level only) and from the associations' publications.

Held back, not merged (`~/poengkart-private-raw/unverified-findings.json`, 56):
quotes a script could not find in the source (mostly first drafts that a later
agent re-quoted), search-result snippets whose page could not be opened, and the
Heltberg Drammen applicants (a school that is not among the 111). The newspaper
archive also gave 114 page references in papers that are only readable at a
library or with a Feide login (Jærbladet on Tryggheim, Aftenposten and Vårt Land
on Kristelig gymnasium, Bergens Tidende on Danielsen); they are listed in
`~/poengkart-private-raw/agents2/out-news.json`.

Corrections from this sweep: Lundeneset ranks on karakterpoeng after priority
groups (was test/audition); Norlights offers IB DP1-DP2 only (no Vg1). Udir
has no pupils 2020-26 for Oasen Strømme (930029017), Rotvoll (982196574), Wang
Ringerike (934794575, new) and Jotunheimen (934836413, new).

Raw material is outside git in `~/poengkart-private-raw/` (about 10 GB).


## Third sweep, 6 Dec 2026: the Wayback Machine and the scanned PDFs

`wayback.py` fetched old versions of the 88 school sites (admission pages, front
pages once a year, news posts, PDFs; 2.1 GB outside git) and `wayback.py grep`
cut 1,511 passages around the admission words out of them. Two readers went
through every passage and recorded 70 figures with a verbatim quote;
`merge_findings.py verify` now reads a snapshot from the local copy and found
every quote. 648 archived PDFs and 50 PDFs of the live crawl have no text layer:
macOS's own text recognition (Vision, no download) read 198 of them, which gave
two more figures (Skoleskipet Gann 2022/23: 301 applicants for 135 places;
Lundeneset's approved capacity from 2010/11).

Result after the merge: **645 figures for 91 of the 111 schools.**

| figure_class | figures |
|---|---|
| cutoff | 9 |
| cutoff_or_mean | 3 |
| mean | 18 |
| requirement | 38 |
| applicants, waitlist | 266 |
| places, pupils | 290 |
| statement, other | 21 |

Ten schools now have a point-like figure. New among them: Skoleskipet Gann
(2016/17 means of those admitted: 4,0 Vg1 TIP, 4,5 and 4,2 on two Vg2 courses;
«rundt 4.0 for å komme inn» in the years before 2015) and Kvitsund gymnas
(«snittet mellom 3,6 og 4 for å kome inn», 2012-2014). New applicant series:
Oslo By steinerskole (336 for 165 places in 2021/22, over 380 for 167 in
2022/23), Drottningborg (2011/12 to 2018/19 by level), Haugesund
Toppidrettsgymnas (117 in 2014/15). The archive holds no yearly cutoff series
for any school either: the conclusion of the second sweep stands.

A sheet shows applicant counts for Vg1 from 2023/24 on only (`figures()` in
`tools/private_schools.py`), so these older and whole-school counts stay in the
research file.

Open: Kristelig Gymnasium's 2019/20 Vg1 applicants are 360 in NRK's 2025 story
and 340 in the parents' council minutes of June 2019, which give 360 for
8. trinn; both are kept, each with its source.

## Fourth sweep, 6 Dec 2026: every other place a figure could be

A separate session ran waves of research agents over: the Wayback Machine again
(deeper, and the schools' old and renamed domains), the National Library's
newspapers and books (nb.no), the annual accounts the schools' owners file with
Brønnøysund (the business register; scanned PDFs, read with text recognition),
Udir's approval decisions and statistics, county council papers and intake
booklets, studies and theses, old Wikipedia revisions, sports and local press,
counsellors' slides, forums, ung.no, video, Common Crawl and county dashboards.
Each direction kept its source texts under `~/poengkart-private-raw/sweep4/`
(`<direction>/sources.jsonl` maps a cited URL to its saved text), and
`merge_findings.py verify` reads those copies instead of fetching again
(`VERIFY_OFFLINE=1` fetches nothing at all).

Result after the merge: **1,096 figures for 103 of the 111 schools** (451 new).

| figure_class | figures |
|---|---|
| cutoff | 14 |
| cutoff_or_mean | 3 |
| mean | 20 |
| requirement | 48 |
| applicants, waitlist | 426 |
| places, pupils | 397 |
| statement, other | 188 |

Still 37 point-like figures in 11 schools, none from 2019 or later. The closest
to a series is Akademiet Drammen: 54,80 lowest points in 2013, means of about
4,5 (MK) and 5,0 (ST) after the final intake in 2013/14, «minst 5,4 i snitt» in
2014/15. Deleted «Inntakskrav» values in old Wikipedia infoboxes (Akademiet
Bergen and Sandnes, 4,6–4,7 for 2008–2011, unsourced there) are kept as
requirements. What paid off was the annual accounts: applicant series for
Skoleskipet Gann (2013–2021), Wang Hamar (2015–2022), Plus-Skolen (2013–2025,
per programme) and Wang Oslo (1,285 applicants for 660 places in 2024/25).

Dead ends: Udir publishes no per-school intake mean for upper secondary (its
school contribution tables measure achievement); complaint decisions are
withheld on eInnsyn; county booklets leave private schools out or pool them;
counsellors' slides, forums and dashboards cover public schools; video captions
need a token; Common Crawl's index was down throughout.

The strongest remaining source is not public: SSB report RAPP2025/33 computes
the mean lower-secondary points of admitted pupils for every upper-secondary
school, 2011–2024, and publishes only group averages. Getting the per-school
means needs a data request to SSB or Udir, which is the owner's call.

statistikkportalen.udir.no's robots.txt disallows all crawling, and
`udir_elevtall.py` read its API: do not run it again until the owner decides
how the pupil counts are sourced.

## School fees (skolepenger), 6 Dec 2026

`fees.py scan` reads the crawl already on disk (no network) and cuts out the
passages that price something; readers turn them into findings with a verbatim
quote; `fees.py verify` keeps a finding only when the quote, and the amount in
it, stand in the cached page, and writes `fees.json` (137 findings: tuition,
boarding, meals priced apart and «no fees» statements). 76 of the 87 schools on the map show a fee
or a no-fee statement. Without one: Otto Treider private gymnas (its robots.txt
forbids automated reading, so its fee page was not opened), nine schools
whose crawled pages state no amount, and Bybroen videregående skole, which
prices Vg2 and Vg3 and says of Vg1 only that it was free through 2025/26. 13 boarding schools also show what
boarding costs (internat), as its own row.
