# Search log per school (5 Dec 2026)

What the cloud thread tried for each of the 111 schools, so a later session can skip dead ends.
`crawl` = scrape.py result (pages/PDFs kept, or the error). `checked` = number of sources the research agent cited.
`blocked/not read` = what the agent could not open. `figures` = kinds of published numbers found.

| School | County | Rank | Crawl | Checked | Blocked / not read | Figures found | Conf |
|---|---|---|---|---|---|---|---|
| Akademiet Kristiansand AS | Agder | grades+sport | 40p/0pdf | 4 |  | places | high |
| Blå Kors videregående skole Grimstad AS | Agder | needs/eligibility | failed: HTTP Error 403: Forbidden / HTTP Error 4 | 4 |  | capacity | high |
| Blå Kors videregående skole Øvrebø AS | Agder | needs/eligibility | failed: [Errno 104] Connection reset by peer / H | 4 | www.ovrebo.vgs.no (connection reset); www.ovrebo.no (Wordfence 'access limited' / 503 - not bypassed) | none | high |
| Drottningborg Vgs AS | Agder | grades | 1p/0pdf (JS site?) | 6 |  | none | high |
| Kvs-Bygland AS | Agder | grades | 14p/1pdf | 4 |  | places | high |
| Kvs-Lyngdal AS | Agder | grades+sport | 40p/0pdf | 5 |  | none | high |
| Oasen skole Strømme AS videregående skole | Agder | unknown | no url | 5 | utdanning.no/bedrift/930029017 (not fetched) | none | low |
| Oasen videregående skole AS | Agder | grades | 19p/0pdf | 5 | Wayback Machine (web.archive.org) not reachable from this environment; agderfk.no søkertall page returned 404 | none | med |
| Stiftelsen Maritim videregående skole Sørl | Agder | grades | 19p/1pdf | 3 |  | places | high |
| Akademiet Vgs Sandvika AS | Akershus | grades | 40p/0pdf | 6 |  | places | high |
| Hoppensprett Akademiet Vgs Jessheim AS | Akershus | grades | no url | 3 |  | minimum points to be admitted, pupil count | high |
| Norges Realfagsgymnas Sandvika AS | Akershus | needs/eligibility | 40p/0pdf | 3 |  | places | high |
| Norges Toppidrettsgymnas Bærum AS | Akershus | grades+sport | 40p/0pdf | 3 | https://opptak.ntg.no/vgs (JS application portal) | capacity, places | high |
| Seiersborg videregående skole Follo AS | Akershus | needs/eligibility | no url | 5 |  | none | high |
| Steinerskolen i Bærum videregående Opplæri | Akershus | n/a | 23p/2pdf | 4 |  | none | med |
| Wang Romerike AS | Akershus | grades+sport | no url | 4 | soknadsportal.wang.no (login portal); issuu brochure (not read) | enrolment, places | high |
| Akademiet Drammen AS | Buskerud | grades | 40p/0pdf | 3 |  | none | med |
| Akademiet Vgs Bragernes Drammen AS | Buskerud | grades | 40p/0pdf | 3 |  | none | high |
| Akademiet Vgs Kongsberg AS | Buskerud | grades | 40p/0pdf | 3 |  | none | med |
| Akademiet Ypsilon videregående skole AS | Buskerud | grades | 40p/0pdf | 4 |  | capacity | high |
| Briskeby videregående skole AS | Buskerud | grades | 35p/0pdf | 4 |  | none | high |
| Norges Toppidrettsgymnas Geilo AS | Buskerud | grades+sport | 40p/0pdf | 8 | opptak.ntg.no/vgs (JS application portal, not read) | intake per year, places | high |
| Tyrifjord videregående skole | Buskerud | grades | 27p/0pdf | 5 |  | none | high |
| Wang Toppidrett Ringerike AS | Buskerud | grades+sport | no url | 5 |  | places | high |
| Båtsfjord private videregående skole AS | Finnmark | grades | 6p/0pdf | 4 | www.bpvsas.com (hijacked domain); utdanning.no (403) | capacity, enrolment | med |
| Create - Lillehammer Kreative videregående | Innlandet | test/audition | 2p/3pdf (JS site?) | 3 | create.no 'Opptak og info' section is rendered client-side and was not extractable with curl | places per programme | high |
| Helsepedagogisk steinerskole på Hedemarken | Innlandet | needs/eligibility | failed: [SSL: CERTIFICATE_VERIFY_FAILED] certifi | 4 | https://hedemarken.steinerskolen.no/wp-content/uploads/2024/10/2024-Inntaksreglement-Helseped-skole.pdf (bot verification wall); https://hedemarken.steinerskole | none | med |
| Hjerleid handverksskole AS | Innlandet | needs/eligibility | 19p/1pdf | 4 | regjeringen.no hearing page id2930538 and handverksskolen.pdf (HTTP 403) | applicants, places | med |
| Jotunheimen vidaregåande skule AS | Innlandet | needs/eligibility | no url | 5 |  | approved capacity | high |
| Moelv videregående skole AS | Innlandet | needs/eligibility | 40p/3pdf | 3 |  | places | high |
| Norges Toppidrettsgymnas Kongsvinger AS | Innlandet | grades+sport | 40p/0pdf | 4 | https://opptak.ntg.no/vgs (JS portal) | capacity, places | high |
| Norges Toppidrettsgymnas Lillehammer AS | Innlandet | grades+sport | 40p/0pdf | 14 | langrenn.com article 'Settes høye krav til søkere på NTG Lillehammer' (404) | capacity, places per sport | high |
| Steinerskolen på Hedemarken avd videregåen | Innlandet | n/a | 1p/0pdf (JS site?) | 4 | https://hedemarken.steinerskolen.no/wp-content/uploads/2025/02/Inntaksregler-sept-2023.pdf (bot verification wall); https://hedemarken.steinerskolen.no/om-oss/  | none | low |
| Wang Hamar AS | Innlandet | grades+sport | 40p/5pdf | 5 | soknadsportal.wang.no (login portal) | average points of applicants/admitted | high |
| Akademiet Toppidrettsgymnas Ålesund AS | Møre og Romsdal | grades+sport | 40p/0pdf | 4 |  | none | high |
| Akademiet Vgs Møre AS | Møre og Romsdal | grades+sport | 40p/0pdf | 5 |  | none | med |
| Akademiet Vgs Ålesund AS | Møre og Romsdal | grades+sport | no url | 4 |  | none | high |
| Vestborg Vgs | Møre og Romsdal | unknown | 32p/0pdf | 6 | some pages with non-ASCII URLs failed in the automated crawl (kristent-miljø, midt-i-sunnmørsalpane); not admission-related | enrolment | med |
| Campus Blå videregående skole AS | Nordland | grades | 30p/0pdf | 8 |  | applicants, applicants / places, first-choice applicants | high |
| Havbruksakademiet Nord AS | Nordland | grades | 2p/5pdf (JS site?) | 6 |  | applicants vs places, places | high |
| Kristen videregående skole Nordland Sti | Nordland | grades | 40p/2pdf | 4 | several kvn.no programme pages render only via JS | places | high |
| Norges Toppidrettsgymnas Bodø AS | Nordland | grades+sport | no url | 5 | https://ntg.no/idrett/mix-sport-ntg-bodo/inntaksregler/ (served other content) | places | high |
| Akademiet Norsk restaurantskole Sti | Oslo | needs/eligibility | 40p/0pdf | 3 |  | none | med |
| Akademiet Oslo AS | Oslo | grades | 40p/0pdf | 5 |  | enrolment | high |
| Akademiet Vgs Bislett AS | Oslo | grades | 40p/0pdf | 4 |  | school size | high |
| Heltberg private gymnas | Oslo | needs/eligibility | 29p/0pdf | 5 |  | none | high |
| Kristelig gymnasium AS videregående skole | Oslo | grades | 40p/1pdf | 5 | web.archive.org snapshots of kg.vgs.no/faq/ (egress blocked) | grade average at first intake | high |
| Natur videregående skole Sti | Oslo | first-come | 28p/1pdf | 4 |  | places | high |
| Norlights International School Oslo AS | Oslo | first-come | 23p/2pdf | 3 |  | none | low |
| Oslo By steinerskole Sti | Oslo | test/audition | 40p/1pdf | 5 |  | none | high |
| Oslo private gymnasium AS | Oslo | needs/eligibility | no url | 7 |  | none | high |
| Otto Treider private gymnas AS | Oslo | grades | 40p/3pdf | 7 |  | places | high |
| Rudolf steinerskolen i Oslo Sti | Oslo | n/a | 40p/1pdf | 2 |  | none | high |
| Stiftelsen ljabruskolen - steinerskole for | Oslo | needs/eligibility | failed: [Errno 104] Connection reset by peer / [ | 6 | vgs inntaksreglement (only on request) | none | med |
| Wang videregående Skole/ Wang Toppidrett | Oslo | grades+sport | 40p/5pdf | 6 | soknadsportal.wang.no (login portal) | places | high |
| Akademiet Sandnes | Rogaland | grades | 40p/0pdf | 6 | rogfk.no 2023 søkertall press-release PDFs return HTML (dead links) | capacity | high |
| Forus friskole - Vgs | Rogaland | test/audition | 40p/0pdf | 5 |  | none | high |
| Hauge videregående skole | Rogaland | needs/eligibility | 14p/0pdf | 3 |  | none | high |
| Haugesund Toppidrettsgymnas AS | Rogaland | grades+sport | failed: [Errno 104] Connection reset by peer / H | 6 | https://www.htg.vgs.no (connection reset / HTTP 503) | approved capacity, minimum points, places per sport | high |
| Lundeneset Vgs | Rogaland | test/audition | 40p/1pdf | 5 |  | none | high |
| Norheim Vgs AS | Rogaland | test/audition | 29p/1pdf | 4 |  | capacity, enrolment | high |
| Skoleskipet Gann | Rogaland | needs/eligibility | 1p/0pdf (JS site?) | 7 | web.archive.org (blocked by egress policy) - archived Gann FAQ snapshots 20230330181540 and 20251016162450 not read | applicants and places, applicants total, grade average at admission, grade average at admission; AMBIGUOUS whether cut-o | high |
| Steinerskolen i Stavanger videregående sko | Rogaland | grades | no url | 5 |  | class size vs approved places | high |
| Tryggheim vidaregåande skule | Rogaland | grades | 32p/0pdf | 7 | soknad.tryggheim.no ID-porten login pages (HTTP 400 in crawl; not needed) | applicants, applicants vs places, enrolment, oversubscription, places | high |
| Tveit vidaregåande skule Sti | Rogaland | unknown | 15p/0pdf | 6 | inntaksreglement not published | pupil count | med |
| Vinterlandbruksskulen i Ryfylke Sti | Rogaland | n/a | 1p/0pdf (JS site?) | 2 | vlr.no: curl gets a JS 'One moment, please... request is being verified' bot wall; front page text was obtained once via WebFetch, sub-pages (/soknad/, /om-skul | none | med |
| Vinterlandbruksskulen på Jæren Sti | Rogaland | n/a | no url | 2 |  | none | high |
| Wang Toppidrett Stavanger AS | Rogaland | grades+sport | 40p/5pdf | 4 |  | classes, places | high |
| Kvitsund gymnas | Telemark | test/audition | 1p/0pdf (JS site?) | 4 | www.kvitsund.vgs.no (no connection; use kvitsund.vgs.no) | none | high |
| Stiftelsen Telemark Toppidrett gymnas | Telemark | grades+sport | 40p/1pdf | 4 |  | none | high |
| Nordborg Vgs | Troms | grades | 1p/0pdf (JS site?) | 4 | nordborg.no/vgs.nordborg.no via curl (JS interstitial); utdanning.no listing returned 403 to WebFetch | none | high |
| Norges Toppidrettsgymnas Tromsø AS | Troms | grades+sport | 40p/0pdf | 5 |  | places | high |
| Aglo videregående skole | Trøndelag | grades | 40p/0pdf | 5 |  | enrolment | med |
| Bybroen videregående skole AS | Trøndelag | grades | 19p/1pdf | 5 | bybroen.vgs.no intermittently resets connections (studietilbud/vg1, media pages); Adresseavisen article on Bybroen and the new intake rules (paywall, not read) | approved places | high |
| Kristen videregående skole Trøndelag | Trøndelag | grades+sport | failed: [Errno 104] Connection reset by peer / [ | 3 | https://www.kvt.vgs.no/ and https://kvt.vgs.no/ HTML pages (TLS reset / proxy tunnel closed / WebFetch 503); only the PDF downloaded; Trøndelag county applicant | none | med |
| Lukas videregående skole AS | Trøndelag | grades | 15p/1pdf | 6 | Trøndelag fylkeskommune admission statistics pages (404) | places | med |
| Momo waldorfskole AS | Trøndelag | needs/eligibility | 3p/3pdf | 4 |  | none | high |
| Steinerskolen i Trondheim videregående sko | Trøndelag | n/a | failed: Tunnel connection failed: 502 Bad Gatewa | 5 | www.steinerskolenitrondheim.no (DNS/connect failure); trondheim-vgs.no (parked domain) | none | low |
| Stiftelsen steinerskolen Rotvoll | Trøndelag | unknown | failed: Tunnel connection failed: 502 Bad Gatewa | 3 | steinerskolenpårotvoll.no / xn--steinerskolenprotvoll-52b.no (DNS/proxy failure); karrierestart.no (403) | capacity, enrolment | low |
| Trondheim Toppidrettsgymnas Sti | Trøndelag | grades+sport | no url | 4 | inntaksreglement referenced on the site but not published or linked | capacity | med |
| Val Skoler AS avd Vgs | Trøndelag | grades | 40p/0pdf | 5 |  | applicants, applicants / places | med |
| Øya videregående skole | Trøndelag | needs/eligibility | failed: [Errno 104] Connection reset by peer / H | 7 | https://oya.vgs.no/sok-skoleplass/ and /oya-videregaende-skole/ (connection resets); web.archive.org (blocked by egress policy); vilbli.no (HTTP 405) | enrolment | med |
| Gjennestad videregående skole | Vestfold | needs/eligibility | 19p/1pdf | 5 | https://www.gjennestadvgs.no/kontakt-oss/ (JS loader) | none | high |
| Signo Grunn- og videregående skole AS | Vestfold | needs/eligibility | 40p/9pdf | 3 |  | places | high |
| Skagerak International School Sti | Vestfold | grades | 40p/1pdf | 3 |  | none | high |
| Slottsfjellet videregående | Vestfold | grades | 22p/4pdf | 4 |  | approved places | high |
| Wang Tønsberg AS | Vestfold | grades+sport | 40p/5pdf | 3 |  | school size | high |
| Akademiet Vgs Bergen AS | Vestland | grades | 40p/0pdf | 5 |  | school size | high |
| Blå Kors videregående skole Hop AS | Vestland | needs/eligibility | failed: HTTP Error 403: Forbidden / HTTP Error 4 | 4 | https://www.hopvgs.no (HTTP 403) | places | high |
| Danielsen Intensivgymnas | Vestland | n/a | 40p/0pdf | 3 |  | none | high |
| Danielsen videregående skole | Vestland | grades | 40p/0pdf | 3 |  | places | high |
| Framnes Kristne vidaregåande skule | Vestland | grades | 31p/0pdf | 5 |  | enrolment | high |
| Kongshaug Musikkgymnas | Vestland | grades | 30p/1pdf | 3 |  | places | high |
| Krokeide videregående skole AS | Vestland | needs/eligibility | 40p/3pdf | 4 |  | places | high |
| Metis Bergen private gymnas AS | Vestland | test/audition | 11p/0pdf | 8 |  | approved capacity | high |
| Metis videregående AS | Vestland | grades+sport | 11p/0pdf | 5 |  | applicants, places | high |
| Norges Toppidrettsgymnas Bergen AS | Vestland | grades+sport | 40p/0pdf | 2 | https://opptak.ntg.no/vgs (JS portal) | places | high |
| Rudolf steinerskolen i Bergen Sti skolen | Vestland | n/a | no url | 5 |  | none | high |
| St. Paul gymnas | Vestland | grades | 40p/0pdf | 2 | https://www.vestlandfylke.no/utdanning-og-karriere/elev/soknad-inntak/test-poenggrenser/ (HTTP 500 'Noe gikk galt') | none | high |
| Steinerskolen på Skjold Helseped Avdeling | Vestland | needs/eligibility | no url | 8 |  | places | high |
| Sygna Vgs | Vestland | needs/eligibility | 39p/7pdf | 6 |  | pupil count, reserved share | high |
| Akademiet Fredrikstad AS Privat videregåen | Østfold | grades | 40p/0pdf | 3 |  | places | high |
| Halden montessoriskole AS | Østfold | first-come | not run | 5 | several hm-skole.no pages reset connections during crawl (fetched inntaksreglement on retry) | capacity, enrolment | low |
| Hans Nielsen Hauge videregående skole | Østfold | grades | 40p/0pdf | 7 |  | applicants / places, enrolment | high |
| Møbelsnekkerskolen AS | Østfold | test/audition | 12p/1pdf | 4 |  | applicants, places | high |
| Plus-Skolen AS Yrkesfaglig Utdanning | Østfold | grades | 15p/0pdf | 6 |  | places | high |
| Seiersborg videregående skole Fredrikstad  | Østfold | needs/eligibility | failed: [SSL: CERTIFICATE_VERIFY_FAILED] certifi | 5 | https://www.seiersborg.vgs.no/ (TLS failure / HTTP 403 on http) | places | high |
| Steinerskolen i Moss videregående skole | Østfold | grades | failed: Tunnel connection failed: 502 Bad Gatewa | 5 | www.steinerskolenmoss.no (DNS/connect failure) | none | high |
| Stiftelsen Østerbo videregående skole | Østfold | needs/eligibility | 11p/0pdf | 3 | some pages reset connection during crawl; fetched on retry | capacity | high |
| Tomb videregående skole | Østfold | grades | no url | 5 |  | applicants, applicants / places, enrolment, enrolment / boarding | high |
| Wang Fredrikstad AS | Østfold | grades+sport | 40p/5pdf | 4 |  | places | high |

# Second sweep (local, 5 Dec 2026)

What was run, per source, and what it gave. Per-school query logs are in
`~/poengkart-private-raw/agents2/work-*/results.jsonl`.

| source | how | result |
|---|---|---|
| School sites, complete | `fullcrawl.py`: 94 of 100 hosts, 1,500 grep hits, every hit sifted | 41 new figures (Aglo applicants 2011-2021, Lundeneset 2023-2024); one point figure already known (KG 4,6) |
| School sites, JS-rendered | `rendercrawl.py`: 37 schools on 40 hosts, headless Chrome | KVT's first-priority applicants per programme 2022-2026, Drottningborg 2012-2013, Gann 2024-2026; no point figure |
| Wayback Machine | `wayback.py`: CDX index for 100 hosts, 18,913 snapshots selected | download unfinished |
| Web search, tracked | 3 waves, every school, 3-11 queries each (DuckDuckGo in a browser; the WebSearch tool ignores `site:`) | Drammens Tidende 2013 (Akademiet Drammen 54,80), NRK 2012/2013 (Akademiet Sandnes, Drammen); the last wave of 234 queries found nothing new |
| Newspaper archive, nb.no | all 64 grade-ranked schools and 30 others, 11 keywords, 2012-2026: ~9,100 hits, 826 open | 19 applicant, place and waiting-list figures; no point figure; 114 references in closed papers |
| County reports | Rogaland Tilstandsrapport 2009 and similar | mean lower-secondary grades of Vg1 pupils for four private schools |
| Brochures, slides, letters | PDFs on school sites and Issuu | Metis parent-meeting slides (the one full table of mean and lowest per programme); KG "vanligvis 4,3-4,5"; Wang letter ~2016 (mean 4,1) |
| Udir Statistikkportalen | `udir_elevtall.py` | pupils per programme and level; applicant statistics exist per county only |
| KFF, owners' annual reports, NRK regional | read in full | applicant totals per chain and school; no point figure |
| vilbli.no, county poenggrense tables, Udir tilsyn | checked | no private schools in them |

Closed or refused: reddit.com and diskusjon.no (not opened), Intrafish (login),
mitthamar.no (unreadable), katolsk.no (unreachable), Facebook and Instagram
(login), 5 dead school domains, 1 school site that refuses scripts.

