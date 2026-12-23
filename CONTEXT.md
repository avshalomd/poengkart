# Poengkart

Poengkart shows the admission thresholds (poenggrenser) of Norwegian upper-secondary schools on a map and estimates a family's chance of a place. Its vocabulary is the official one from Udir's Grep register, vigo.no and the counties' own publications; nothing is coined for the app. Norwegian terms are canonical; the English in parentheses is a gloss for the docs.

## Language

**Poenggrense** (threshold):
The points of the last applicant admitted to a programområde at a school in one intake; a grade average × 10. It says what it took to get in, not what the school requires.
_Avoid_: cut-off, points requirement, minimum points

**Karaktersnitt** (grade average):
The mean of a pupil's grades, 1–6 with two decimals; the figure a pupil knows and the one the app asks for. The app never prints it back as «your points»: a county can add a tillegg on top, and the intake system, not Poengkart, works out the final figure.
_Avoid_: snittpoeng, gjennomsnittskarakter (in UI), GPA

**Karakterpoeng** (grade points):
The karaktersnitt × 10, the scale every poenggrense is published in (4,25 in average is 42,5). Thresholds, graphs and forecasts stay in it.
_Avoid_: poengsum, skolepoeng (that is the Vg3 figure), points score

**Tallkarakter** (numeric grade):
A grade from 1 to 6 in a subject, as opposed to a subject with no numeric grade (fritak, exemption, or «IV», ikke vurdert, not assessed). A pupil with a numeric grade in every counting subject has a full grade record and at least 10,0 karakterpoeng.
_Avoid_: karakter alone where the numeric kind matters, grade score

**Fortrinnsrett** (statutory priority right):
A legal right to a place ahead of the points queue; a programområde filled through it has no poenggrense.
_Avoid_: priority quota, special admission

**Utdanningsprogram**:
One of Udir's national Vg1 programmes (Studiespesialisering, Helse- og oppvekstfag, …); the top level of the official hierarchy.
_Avoid_: category, programme category, lens, program

**Programområde**:
The specialisation within an utdanningsprogram at Vg2 and Vg3; the unit a poenggrense is published for.
_Avoid_: course, track

**Vg1 / Vg2 / Vg3**:
The three years of upper secondary school.
_Avoid_: grade 11–13, first/second/third year

**Fylke** (county):
The fylkeskommune owns the upper-secondary schools and publishes the poenggrenser; every figure belongs to exactly one fylke. A school that has changed county is filed under its county today, and the years another county published are named on its page (`former_county`: Røyken, Buskerud 2012–2014).
_Avoid_: region, intake area

**Inntaksområde** (intake area):
A group of kommuner whose residents go first at the area's Vg1 programmes in Akershus, Trøndelag and Vestland (Akershus and Trøndelag write «inntaksregion»; the app says inntaksområde for all three). A published poenggrense there is the residents'. Some programmes take applicants from the whole county, and in every county its own residents go before others (`web/src/home.ts`). Innlandet and Telemark steer by nærskole (nearest school) instead.
_Avoid_: catchment (in UI), krets, sone

**Fylkestillegg** (county supplement):
Nordland's 2013–2015 tables add 800 points to every applicant from the county («Fylkestillegget er 800 poeng»); the figures are published with it subtracted, except the landslinjer, which carry none.
_Avoid_: bonus, offset, county points

**Ønske** (wish):
One ranked entry, a school plus a programme, in the applicant's vigo application.
_Avoid_: choice, pick, selection

**Videregående skole** (upper-secondary school):
The school a poenggrense belongs to; owned by the fylkeskommune. "Skole" alone means this in Poengkart.
_Avoid_: high school, college

**10. trinn**:
The final year of ungdomsskole, when the family files the vigo application; Poengkart's launch audience is the parents of these pupils.
_Avoid_: 10th grade, year 10

**Rådgiver** (school counsellor):
The ungdomsskole adviser who guides pupils through the application; a distribution channel, not a launch user.
_Avoid_: counsellor (except as gloss), advisor

**Inntak** (intake):
One publication of poenggrenser by a fylke; numbered "1. inntak", "2. inntak" as on the vigo letter. Which inntak a county publishes is a property of the county.
_Avoid_: round, inntaksomgang, intake round

## Cell states

Every (school, programområde, year) cell is exactly one of these. Internal tokens in the JSON stay `number`, `0`, `open`, `F`, `D`, `U`.

**Poenggrense** (number):
See above.

**Poenggrense under 10,0** (a threshold below 10,0; token: a number above 0 and below 10):
The last one admitted lacked a tallkarakter in some subjects, so everyone with a full grade record got in (Oslo's rule, 5 Oct 2026: with fewer than seven counting tallkarakterer the score is their sum / 16 × 10). Shown as printed with a note (`partialRecordNote`), kept out of every average (`inMean`) and read as «ingen venteliste» by the model (`belowFullRecord`, `cell_state` in `tools/model.py`). Not an error to correct, unless the county says it is (Rogaland's 3,0 for Bergeland 2026, `docs/data-notes.md`).
_Avoid_: invalid threshold, partial points, error

**Ingen venteliste** (no waiting list; token `open`):
Every qualified applicant was admitted; this is not a poenggrense of zero. In Møre og Romsdal the state is the county's own dashboard rule — a figure of 25 or less is shown as `*`, «alle kom inn, eller at laveste karakter var under 25» (an exact 25,0 is starred too) — applied in `tools/extractors/mro.py`; a proxy for the observed state, until the county links capacity data (see `docs/data-notes.md`). Telemark's and Vestfold's extracts have no such state: they give the lowest points among the admitted for every offered programme, so no cell of theirs is ever `open`.
_Avoid_: uten venteliste, open, ledig, alle inntatt

**Gjennomkar** (mean points of the admitted; `means` in `schools.json`, `admitted_mean` in `samples.csv`):
Møre og Romsdal's extract publishes it beside every Nedrekar (the poenggrense); no other county does. Where it equals the poenggrense, one applicant set the figure; the forecast model's backtest chooses what weight such a cell gets (`single_weight` in `model.json`).
_Avoid_: snittpoeng, average score, mean threshold

**Fullt, siste inntatte uten poeng** (filled, last admitted had no points; token `0`):
The programområde filled, but the last admitted applicant had no registered points, so everyone with points got in. Counties print this as its own state. Where a county prints «laveste poeng inntatte» (the lowest points among the admitted) instead of a poenggrense, as Nordland does for 2019–2021, a `0` is only the figure 0,0: nothing says the programområde filled, and the app prints the number (`zeroIsFill` in `web/src/helpers.ts`).
_Avoid_: alle med poeng, zero, null

**Fortrinnsrett** (token `F`):
See above; the programområde filled through the statutory right and has no poenggrense.
_Avoid_: fortrinnskvote, priority quota

**Inntak etter dokumentasjon** (admission by documentation; token `D`):
Admission decided on documents or interview (IB, elite sport), so no poenggrense exists.
_Avoid_: dokumentasjonsinntak, individual assessment

**Veiledende poenggrense** (a threshold that is only a guide; `guide` on the programme row):
Buskerud's footnote on cells where places go by interview or skill as well as grades (YSK, musikk, dans og drama, toppidrett): «Poenggrense er kun veiledende». The figure is printed with the county's sentence and gets no forecast or chance. Not the same as the county-wide request in Vestfold that all its figures be read as veiledende. _Avoid_: estimate, approximate threshold.

**Utgått** (discontinued; token `U`):
The programområde was not offered that year.
_Avoid_: nedlagt, gone, closed

**Ingen data** (no data):
No figure published for that school, county or year; not a cell state, the absence of one.
_Avoid_: ikke data, ingen tall, mangler

## Private schools

**Privat skole** (private school):
An upper-secondary school that runs its own intake under its own inntaksreglement and is not in the county's poenggrenser. On the map it is a hollow ring with an information page: no poenggrense, no sjanse for plass, not in the model. The term follows privatskolelova and Utdanningsdirektoratet's «private skoler».
_Avoid_: friskole (the law's name from 2015 to 2022), privatskole as a label on the sheet, diamond (the first marker)

**Inntaksreglement** (admission rules):
The school's own document on who is admitted and in what order; the sheet links to it and summarises it as «Inntaket bygger på».
_Avoid_: opptaksregler, opptaksreglement

**Skolepenger** (school fees):
What a pupil pays the private school for the teaching, as the school's own page states it for a school year: per år, per måned or per halvår, lowest to highest across its programmes, or «Ingen skolepenger» where the school says it charges none. Boarding and a sports school's separate sports costs are not part of the figure. The word is privatskolelova's.
_Avoid_: skoleavgift, egenandel, elevbetaling, skolekostnad (schools' own variants), tuition as a Norwegian label

**Internat** (boarding):
What living at a boarding school costs, as the school states it, lowest to highest across its rooms: its own row under Skolepenger. Most schools price kost og losji (meals and room) together; where the meals are priced apart the row says «pluss kost», and a base price with supplements reads «fra».
_Avoid_: hybel (a rented room off the school), internatpenger and oppholdspenger as labels (schools' own variants)

**Løpende inntak** (rolling intake):
The school takes applicants as they come once its dated søknadsfrist has passed; shown only where the school's rules say so («1. mars, deretter løpende inntak»).
_Avoid_: fortløpende opptak, etterinntak

**Søkertall** (applicant counts):
How many applied to Vg1 or to one utdanningsprogram at a private school in a school year, as the school or a newspaper stated it, each with its source. It is not a sjanse for plass, and whole-school counts are left out.
_Avoid_: søkermasse, popularity

**Elevtall** (pupil counts):
Pupils at the school on 1 October, from Utdanningsdirektoratet: per utdanningsprogram on Vg1, and the whole school (Vg1–Vg3) in one total. Not places.
_Avoid_: plasser, kapasitet

## Chance

**Sjanse for plass** (chance of a place):
The model's probability that an applicant with given points gets a place in a programområde at the next inntak. A programområde that has never had a venteliste gets no forecast; it counts as 95%, or 90% for a karaktersnitt under 3,5, on the map, in the lists and on the school page.
_Avoid_: odds, likelihood, probability of admission (in UI)

**Sannsynlig / mulig / lite sannsynlig** (likely / possible / unlikely):
The three bands of sjanse for plass, at 70% and 35%; green, amber, red. Code keys: `likely`, `possible`, `unlikely`.
_Avoid_: realistic, long, safe, reach

## Model vocabulary (English, no official Norwegian term exists)

These never reach a family raw; the report and the code use them in English.

**Cell**: one (school, programområde, year) observation. _Avoid_: sample (outside the SQLite table name), row, datapoint.
**Series**: one school × programområde over the years. _Avoid_: occurrence, track.
**Forecast**: the model's expected poenggrense and spread for the next inntak. _Avoid_: prediction, estimate.
**Fill probability**: the probability that a programområde forms a queue at all (has a poenggrense rather than ingen venteliste). _Avoid_: pi, p_fill, queue probability (outside code).
**Backtest**: forecasting each past year from the years before it; the source of every accuracy claim. _Avoid_: validation, held-out (as a noun).
**Held-out county**: a county whose figures the app publishes but which stays outside every fit, the backtest and the technical report's numbers, because its source carries no fill state. _Avoid_: excluded county, blind county.
**Satellite fit**: the fit that forecasts a held-out county's schools from its own cells alone, off the finished model's intercept and programme effects; never scored. _Avoid_: side model, local model.
