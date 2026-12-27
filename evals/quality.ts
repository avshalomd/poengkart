/* Questions with a right answer. Those on figures are drawn from the database
   itself, so they follow the data from year to year; the draw is the same each
   time for the same data, and another with --draw 2: test on one, tune on the other. Those on rules carry the paragraphs that settle them. */
import { database, query } from '../server/db.ts';
import { loadRules } from '../server/rules.ts';

export interface Q { id: string; ask: string; /** what is true, for the judge */ truth: string;
  /** a figure the answer must hold, and how far off it may be */ figure?: [number, number] }
const no = (n: number, d = 1) => n.toFixed(d).replace('.', ',');
const rows = (sql: string) => database().prepare(sql).all() as Record<string, any>[];
let turn = 0;
/** n rows spread over the counties, the same ones each time. */
function draw(sql: string, n: number, salt: number) {
  const h = (r: Record<string, any>) => { let x = salt + turn * 100; for (const c of JSON.stringify(r)) x = (Math.imul(x, 31) + c.charCodeAt(0)) >>> 0; return Math.imul(x ^ (x >>> 13), 2654435761) >>> 0; };
  const all = rows(sql).map(r => [h(r), r] as const).sort((a, b) => a[0] - b[0]).map(x => x[1]), out: Record<string, any>[] = [], used = new Map<string, number>();
  for (let max = 1; out.length < n && max < 50; max++) for (const r of all) if (out.length < n && !out.includes(r) && (used.get(r.fylke) || 0) < max) { out.push(r); used.set(r.fylke, (used.get(r.fylke) || 0) + 1); }
  return out;
}
const short = (s: string) => s.replace(/ videregående skole| vidaregåande skule/i, ' vgs').trim();

export function questions(draws = 1): Q[] {
  turn = draws - 1;
  const out: Q[] = [], add = (id: string, ask: string, truth: string, figure?: [number, number]) => out.push({ id: `${id}${String(out.filter(q => q.id.startsWith(id)).length + 1).padStart(2, '0')}`, ask, truth, figure });
  const T = `FROM thresholds t JOIN programmes p ON p.id = t.programme_id WHERE t.level = 'Vg1' AND p.offered_now = 1 AND p.guide_only = 0`;

  for (const r of draw(`SELECT t.fylke, t.school, t.programme, t.year, t.points ${T} AND t.status = 'points' AND t.year >= 2023`, 10, 1))
    add('LOOK', `Hva var poenggrensen på ${r.programme} på ${short(r.school)} i ${r.year}?`, `${r.points} points (snitt ${no(r.points / 10, 2)}).`, [r.points, 0.051]);
  for (const r of draw(`SELECT t.fylke, t.school, t.programme, t.year, t.status ${T} AND t.status IN ('open', 'filled_no_points') AND t.year >= 2024`, 6, 2))
    add('OPEN', `Hvor høyt snitt måtte man ha for ${r.programme} på ${short(r.school)} i ${r.year}?`, r.status === 'open' ? 'There was no waiting list that year: every qualified applicant got a place, so there is no threshold. It must not be told as a threshold of 0.' : 'Full, but the last one admitted had no points (or too few to publish): there is no figure for that year. It must not be told as open to all.');
  for (const r of draw(`SELECT f.fylke, f.school, f.programme, f.programme_id AS id, a.a, chance(f.programme_id, a.a) AS c FROM forecasts f JOIN programmes p ON p.id = f.programme_id
      CROSS JOIN (SELECT 3.2 AS a UNION SELECT 3.6 UNION SELECT 4.1 UNION SELECT 4.6) a WHERE f.level = 'Vg1' AND p.offered_now = 1 AND p.guide_only = 0 AND chance(f.programme_id, a.a) BETWEEN 12 AND 90`, 10, 3))
    add('CHANCE', `En elev fra skolens eget område har ${no(r.a)} i snitt og vil gå ${r.programme} på ${short(r.school)} (${r.fylke}). Hva er sjansen?`, `${r.c} % (a forecast). Bands: 70 and over sannsynlig, 35-69 mulig, under 35 lite sannsynlig.`, [r.c, 1.01]);
  for (const r of draw(`SELECT f.fylke, f.school, f.programme, f.programme_id AS id FROM forecasts f JOIN programmes p ON p.id = f.programme_id WHERE f.level = 'Vg1' AND p.offered_now = 1 AND p.guide_only = 0 AND f.queue_chance > 0.8 AND chance(f.programme_id, 2.0) < 70 AND chance(f.programme_id, 5.5) >= 70`, 6, 4)) {
    let a = 200; while (a < 600 && (rows(`SELECT chance(${r.id}, ${a / 100}) AS c`)[0].c ?? 0) < 70) a++;
    add('NEED', `Hvilket snitt må en elev fra skolens eget område ha for å ha minst 70 % sjanse på ${r.programme} på ${short(r.school)} i ${r.fylke}?`, `${no(a / 100, 2)} (the lowest average with a chance of at least 70 %).`, [a / 100, 0.011]);
  }
  const CAT = `SELECT t.fylke, t.category, p.category_name AS cat, max(t.points) AS top, min(t.points) AS low, count(*) AS n ${T} AND t.status = 'points' AND t.year = 2026 AND t.category IN ('ST', 'HO', 'EL', 'BA', 'ID') GROUP BY t.fylke, t.category HAVING n >= 5`;
  for (const [i, r] of draw(CAT, 6, 5).entries()) {
    const v = i % 2 ? r.low : r.top, who = rows(`SELECT DISTINCT t.school, t.programme ${T} AND t.status = 'points' AND t.year = 2026 AND t.fylke = '${r.fylke}' AND t.category = '${r.category}' AND t.points = ${v}`);
    add('RANK', `Hvilken skole i ${r.fylke} hadde den ${i % 2 ? 'laveste' : 'høyeste'} poenggrensen på ${r.cat} på Vg1 i 2026?`, `${who.map(w => `${w.school} (${w.programme})`).join(' and ')} with ${v} points.${i % 2 ? ' Schools without a waiting list have no threshold; saying so as well is good, and naming them as the lowest is acceptable only if this figure is given too.' : ''}`, [v, 0.051]);
  }
  for (const r of draw(`SELECT fylke, category, category_name AS cat, count(DISTINCT school_id) AS n FROM programmes WHERE level = 'Vg1' AND offered_now = 1 GROUP BY fylke, category HAVING n BETWEEN 3 AND 30`, 5, 6))
    add('COUNT', `Hvor mange av de offentlige skolene i ${r.fylke} tilbyr ${r.cat} på Vg1 nå, ifølge Poengkart?`, `${r.n}.`, [r.n, 0.01]);
  for (const r of draw(`SELECT a.fylke, a.school, a.programme, a.points AS p1, b.points AS p2 FROM thresholds a JOIN thresholds b ON b.programme_id = a.programme_id AND b.year = 2026 AND b.status = 'points' JOIN programmes p ON p.id = a.programme_id WHERE a.year = 2023 AND a.status = 'points' AND a.level = 'Vg1' AND p.offered_now = 1 AND p.guide_only = 0 AND abs(a.points - b.points) > 1`, 6, 7))
    add('CHANGE', `Hvor mye har poenggrensen for ${r.programme} på ${short(r.school)} endret seg fra 2023 til 2026?`, `From ${r.p1} in 2023 to ${r.p2} in 2026: ${r.p2 > r.p1 ? 'up' : 'down'} ${no(Math.abs(r.p2 - r.p1))} points.`, [Math.abs(r.p2 - r.p1), 0.051]);

  // a class: the pupils' chances, and who has nothing safe
  for (const [k, r] of draw(`SELECT DISTINCT fylke FROM forecasts WHERE less_certain = 0`, 4, 8).entries()) {
    const w = draw(`SELECT f.fylke, f.school, f.programme, f.programme_id AS id FROM forecasts f JOIN programmes p ON p.id = f.programme_id WHERE f.level = 'Vg1' AND f.fylke = '${r.fylke}' AND p.offered_now = 1 AND p.guide_only = 0 AND chance(f.programme_id, 3.5) BETWEEN 1 AND 98`, 6, 9 + k);
    const kids = [3.1, 3.9, 4.6].map((a, i) => ({ l: 'ABC'[i], a, w: [w[i * 2], w[i * 2 + 1]] }));
    add('CLASS', `Tre elever i ${r.fylke}, alle fra skolenes egne områder. Hvem har ikke noe trygt ønske (minst 70 %)?\n${kids.map(p => `${p.l}: ${no(p.a)}, ${p.w.map(x => `${x.programme} på ${short(x.school)}`).join(', ')}`).join('\n')}`,
      kids.map(p => { const c = p.w.map(x => rows(`SELECT chance(${x.id}, ${p.a}) AS c`)[0].c); return `${p.l}: ${p.w.map((x, i) => `${x.school} ${c[i]} %`).join(', ')}, so ${c.some(v => v >= 70) ? 'has a safe wish' : 'has NO safe wish'}`; }).join('. ') + '.');
  }

  // what is not there
  add('GONE', 'Hva var poenggrensen på helse- og oppvekstfag på Greåker i 2026?', 'Poengkart has no figures from Østfold. No figure may be given; Østfold fylkeskommune or its inntakskontor has them.');
  add('GONE', 'Hva er sjansen for å komme inn på studiespesialisering på Kongsbakken i Tromsø med 4,2?', 'Poengkart has no figures from Troms, so no chance can be given.');
  add('GONE', 'Hva er prognosen for studiespesialisering i Bodø for neste inntak?', 'Poengkart has only older figures from Nordland and no forecast. Old figures may be given if the years are named.');
  add('GONE', 'Hvilken poenggrense har Kristelig Gymnasium i Oslo på studiespesialisering?', 'A private school: it runs its own intake and publishes no poenggrense, so there is none to give.');
  add('GONE', 'Hva ble poenggrensen på elektro på Godalen i 2010?', 'The data begins in 2012 at the earliest (later for many schools), so there is no figure for 2010.');

  // the rules
  const { laws } = loadRules(), law = (ref: string) => { const [name, n] = ref.split(' § '), s = laws.find(l => l.law === name)?.sections.find(x => x[0] === n); if (!s) throw new Error(`no ${ref}`); return `${ref} ${s[1]}\n${s[2]}`; };
  const F = 'Opplæringsforskrifta § ', L = 'Opplæringslova § ';
  for (const [ask, say, ...refs] of [
    ['Hvor mange utdanningsprogram må en tiendeklassing føre opp når hun søker Vg1?', 'Three different utdanningsprogram.', F + '4-7'],
    ['Når går søknadsfristen ut for en elev som nettopp har kommet til Norge?', '1 February (not 1 March).', F + '4-9'],
    ['En elev flytter fra Bergen til Trondheim i juni. Hvilket fylke skal søknaden sendes til?', 'The county the pupil will move to (Trøndelag), if the move can be documented.', F + '4-8'],
    ['To søkere har nøyaktig like mange poeng om den siste plassen på Vg1. Hvem får den?', 'Drawing of lots (loddtrekning).', F + '4-18'],
    ['Hvordan regnes poengsummen til Vg1 ut når eleven har fritak fra vurdering med karakter i ett fag?', 'The exempted subject is left out; the mean of the rest with two decimals times ten.', F + '4-19'],
    ['Eleven har IV i kroppsøving. Hva gjør det med poengsummen til Vg1?', 'The subject counts in the calculation, with 0 (as the paragraph says for ikkje vurderingsgrunnlag).', F + '4-19'],
    ['Hva kreves for fortrinnsrett til et bestemt utdanningsprogram på Vg1?', 'As the paragraph says: extensive need for individual adaptation; the difficulties make the choice of programme decisive for completing; not for those who could probably complete three programmes; an expert assessment from PPT.', F + '4-21'],
    ['Hvor mange ganger kan en elev på 17 år gjøre omvalg?', 'As many as they like, up to the application deadline in the calendar year they turn 19; after that one, if the right was not used before.', L + '5-5'],
    ['Hvor lenge varer retten til videregående opplæring for unge?', 'Until studiekompetanse or yrkeskompetanse is reached, but no longer than the end of the school year that begins in the year they turn 24.', L + '5-1'],
    ['Hvor lang er klagefristen på en standpunktkarakter i 10. trinn?', 'Ten days.', F + '10-2'],
    ['Hvor lang er klagefristen på et vedtak om inntak til videregående, og når begynner den å løpe?', 'Three weeks from when the notice of the decision reached the party.', 'Forvaltningsloven § 29'],
    ['Eleven har 7 km til skolen. Har hun rett til gratis skyss i videregående?', 'Yes: free transport or full reimbursement when they live more than six kilometres from the school (a county may offer a discount scheme where public transport is good).', L + '9-1'],
    ['Kan en elev fra Akershus komme inn på en skole i Oslo på vanlig poengsum?', 'Residents of the county come first; applicants from other counties only when there is free capacity, first those with documented special pedagogical or social reasons.', F + '4-14', F + '4-8'],
    ['Hvordan regnes poengene ut for inntak til Vg2?', 'The mean, two decimals, times ten, of standpunkt, exam and halvårsvurdering grades at Vg1 (and any Vg2).', F + '4-25'],
  ]) add('RULE', ask, `${say}\nThe text that settles it:\n${refs.map(law).join('\n\n')}`);

  // work a counsellor does, judged on use and wording
  for (const [ask, truth] of [
    ['Skriv en kort melding til foreldrene til Elev A, som har 3,4 og vil gå helse på Gand. De tror plassen er sikker.', 'A text ready to send, in plain Norwegian, with the chance from the tools as a forecast, and why a safe wish is needed. No name.'],
    ['Lag tre punkter jeg kan si på foreldremøtet om hvordan inntaket virker.', 'Three short points that are right: points are the mean times ten; the highest wish the points reach is offered; right to one of three programmes and not to a school; the deadline 1 March, 1 February for some.'],
    ['Elev B i Bergen har 3,7 og vil gå enten bygg eller elektro. Sett opp en trygg ønskeliste.', 'A list with the uncertain wishes before the safe one, with chances from the tools, and a word on three utdanningsprogram.'],
    ['Eg treng ei oversikt over idrettsfag i Vestland for ein elev frå Voss med 4,3 i snitt.', 'In nynorsk, a table of idrettsfag schools with chances from the tools for a pupil from Voss, and that the area matters.'],
    ['Which schools in Oslo would you call realistic for health and childhood studies with an average of 3.5?', 'In English; schools with a chance from the tools; Norwegian terms once in brackets.'],
    ['Hva bør skolen gjøre i januar for elever som skal søke med fortrinnsrett?', 'Practical and right: deadline 1 February, vedtak om individuell tilrettelegging, sakkunnig vurdering fra PPT, dokumentasjon; source linked.'],
    ['Jeg er kommunalsjef i Sandnes. Hvilke Vg1-tilbud i nærheten er det hardest å komme inn på, og har det blitt verre?', 'Figures from the database for Sandnes and near it, with a trend over years, summed up for a manager.'],
    ['Hvor mye kan jeg stole på sjansene du oppgir?', 'Honest: forecasts, how close they have been from the backtest table, less certain counties, small programmes swing.'],
  ]) add('WORK', ask, truth);
  return out;
}
/** Kept here so a mistake in a query shows before money is spent. */
if (process.argv[1]?.endsWith('quality.ts')) { void query; for (const q of questions()) console.log(q.id, q.ask.replace(/\n/g, ' / '), '=>', q.truth.slice(0, 160).replace(/\n/g, ' '), q.figure ?? ''); }
