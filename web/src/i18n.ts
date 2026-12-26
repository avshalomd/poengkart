import { S } from './state';
/* ================= i18n ================= */
// Udir's fifteen utdanningsprogram, keyed by the register's own two-letter
// codes, plus påbygging — which is not an utdanningsprogram but is a thing a
// pupil picks. Names and English titles are Udir's; see tools/taxonomy.py and
// docs/programme-categories.md for where each one comes from.
export const CATS = {
  ST: { no: 'Studiespesialisering',        en: 'General studies' },
  ID: { no: 'Idrettsfag',                  en: 'Sports' },
  MD: { no: 'Musikk, dans og drama',       en: 'Music, dance & drama' },
  KD: { no: 'Kunst, design og arkitektur', en: 'Art, design & architecture' },
  MK: { no: 'Medier og kommunikasjon',     en: 'Media & communication' },
  IM: { no: 'Informasjonsteknologi og medieproduksjon', en: 'IT & media production' },
  EL: { no: 'Elektro og datateknologi',    en: 'Electrical & computer tech' },
  HS: { no: 'Helse- og oppvekstfag',       en: 'Healthcare & childhood' },
  BA: { no: 'Bygg- og anleggsteknikk',     en: 'Building & construction' },
  TP: { no: 'Teknologi- og industrifag',   en: 'Technology & industry' },
  RM: { no: 'Restaurant- og matfag',       en: 'Restaurant & food' },
  SR: { no: 'Salg, service og reiseliv',   en: 'Sales, service & tourism' },
  NA: { no: 'Naturbruk',                   en: 'Agriculture & nature' },
  FD: { no: 'Frisør, blomster, interiør og eksponeringsdesign', en: 'Hairdressing, floristry, interior & display design' },
  DT: { no: 'Håndverk, design og produktutvikling', en: 'Crafts, design & product development' },
  PB: { no: 'Påbygg',                      en: 'Supplementary year' },
};
// an intake year as the school year it starts, the form the counties' own
// documents use: 2027 → «2027/28»
export const schoolYear = y => `${y}/${String((+y + 1) % 100).padStart(2, '0')}`;
export const ordEn = r => `${r}${r === '1' ? 'st' : r === '2' ? 'nd' : r === '3' ? 'rd' : 'th'}`;
// months spelled out by hand: Intl's month names depend on the ICU data the
// browser ships, and «11. oktober 2026» has to read the same everywhere
const MONTHS_NO = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli',
                   'august', 'september', 'oktober', 'november', 'desember'];
const MONTHS_EN = ['January', 'February', 'March', 'April', 'May', 'June', 'July',
                   'August', 'September', 'October', 'November', 'December'];
/** 'YYYY-MM-DD' → its parts (month 0-based), or null for anything else */
export function isoDay(iso: unknown): { y: number; m: number; d: number } | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[3] < 1 || +m[3] > 31) return null;
  return { y: +m[1], m: +m[2] - 1, d: +m[3] };
}

export const T = {
  /* the KI chat (radgiver.ts): a local experiment. «KI» is Språkrådet's word
     for AI; the chat is not the school's rådgiver and never says it is */
  chatOpen: { no: 'Spør KI om søknaden', en: 'Ask AI about your application' },
  chatTitle: { no: 'KI-hjelp til søknaden', en: 'AI help with your application' },
  chatBeta: { no: 'test', en: 'test' },
  chatClose: { no: 'Lukk', en: 'Close' },
  chatNew: { no: 'Ny samtale', en: 'New conversation' },
  chatSend: { no: 'Send', en: 'Send' },
  chatStop: { no: 'Stopp', en: 'Stop' },
  chatPlaceholder: { no: 'Skriv et spørsmål …', en: 'Ask a question …' },
  chatNote: {
    no: 'KI kan ta feil. Sjekk viktige valg med rådgiveren på skolen din. Ikke skriv navn eller andre personopplysninger.',
    en: 'AI can be wrong. Check important choices with your school’s rådgiver (counsellor). Don’t type names or other personal details.',
  },
  chatHello: {
    no: 'Hei! Jeg kan hjelpe deg med å velge utdanningsprogram og skoler og å sette opp ønskene dine. Jeg ser det du ser: skolen du har åpnet, snittet ditt og ønskelista di.',
    en: 'Hi! I can help you choose an utdanningsprogram (education programme) and schools, and set up your ønsker (wishes). I see what you see: the school you have open, your grade average and your list of wishes.',
  },
  chatSugList: { no: 'Hjelp meg å sette opp ønskene mine', en: 'Help me set up my wishes' },
  chatSugFit: { no: 'Hvilke skoler passer med snittet mitt?', en: 'Which schools fit my grade average?' },
  chatSugSchool: { no: s => `Hva betyr tallene for ${s}?`, en: s => `What do the figures for ${s} mean?` },
  chatSugCheck: { no: 'Er ønskelista mi trygg nok?', en: 'Is my list of wishes safe enough?' },
  chatSugHow: { no: 'Hvordan bør jeg rangere ønskene?', en: 'How should I rank my wishes?' },
  chatTool: {
    no: { search_schools: 'Søker etter skoler …', school_details: 'Ser på skolen …', compare_schools: 'Sammenligner skoler …',
          check_wishes: 'Sjekker ønskelista …', county_info: 'Sjekker reglene i fylket …', private_schools: 'Ser på private skoler …' },
    en: { search_schools: 'Searching schools …', school_details: 'Looking at the school …', compare_schools: 'Comparing schools …',
          check_wishes: 'Checking your wishes …', county_info: 'Checking the county’s rules …', private_schools: 'Looking at private schools …' },
  },
  chatDidAdd: { no: (n, x) => `Lagt til som ønske ${n}: ${x}`, en: (n, x) => `Added as wish ${n}: ${x}` },
  chatDidRemove: { no: x => `Fjernet fra ønskelista: ${x}`, en: x => `Removed from your wishes: ${x}` },
  chatDidRemoveN: { no: n => `Fjernet ${n} ønsker fra lista`, en: n => `Removed ${n} wishes from your list` },
  chatDidClear: { no: 'Ønskene er tømt', en: 'Your wishes are cleared' },
  chatDidFilter: { no: x => `Viser ${x}`, en: x => `Showing ${x}` },
  chatNearFrom: { no: x => `avstand fra ${x}`, en: x => `distance from ${x}` },
  chatDidMove: { no: (x, n) => `Flyttet ${x} til ønske ${n}`, en: (x, n) => `Moved ${x} to wish ${n}` },
  chatDidOpen: { no: x => `Åpnet ${x}`, en: x => `Opened ${x}` },
  chatDidPoints: { no: x => `Snittet ditt er satt til ${x}`, en: x => `Your grade average is set to ${x}` },
  chatUndo: { no: 'Angre', en: 'Undo' },
  chatUndone: { no: 'Angret', en: 'Undone' },
  chatBusy: { no: 'Det er mye pågang akkurat nå. Prøv igjen om et halvt minutt.', en: 'It’s busy right now. Try again in half a minute.' },
  chatRate: { no: 'Du har sendt mange meldinger på kort tid. Vent litt og prøv igjen.', en: 'You’ve sent a lot of messages in a short time. Wait a little and try again.' },
  chatError: { no: 'Noe gikk galt. Prøv igjen.', en: 'Something went wrong. Try again.' },
  chatRetry: { no: 'Prøv igjen', en: 'Try again' },
  // the day the figures last changed (schools.json's updated.date), not the
  // day the site was deployed: a redeploy with the same figures keeps it
  introUpdated: {
    no: iso => { const d = isoDay(iso); return d ? `Tallene ble sist oppdatert ${d.d}. ${MONTHS_NO[d.m]} ${d.y}.` : ''; },
    en: iso => { const d = isoDay(iso); return d ? `Figures last updated ${d.d} ${MONTHS_EN[d.m]} ${d.y}.` : ''; },
  },
  introScope: {
    // n and f count every school and county in the dataset, as the page
    // description and the share card do; `shown` is what the map draws while
    // schools without recent figures are hidden (it read «230 skoler i 10
    // fylker» beside a description that said 288 in twelve)
    no: (n, f, y0, y1, shown, since) => `Dekker ${n} skoler i ${f} fylker, ${y0}–${y1}.`
      + (shown && shown < n ? ` Kartet viser de ${shown} som har tall fra ${since} eller senere.` : ''),
    en: (n, f, y0, y1, shown, since) => `Covers ${n} schools across ${f} counties, ${y0}–${y1}.`
      + (shown && shown < n ? ` The map shows the ${shown} with figures from ${since} or later.` : ''),
  },
  introTitle: { no: 'Slik leser du kartet', en: 'How to read this map' },
  introSteps: {
    no: [
      ['Poenggrensen er karaktersnittet ganger ti',
       'Den viser poengene til den siste som fikk plass. Lå du over, ville du kommet inn det året.'],
      ['Jo mørkere prikk, desto høyere grense',
       'Hver prikk er en skole. Trykk på den for å se programområdene og utviklingen år for år. Store prikker har fylt opp de fleste programområdene sine.'],
      ['Skriv inn karaktersnittet ditt for å se sjansen din',
       'Prikkene får farge etter sjansen for plass: sannsynlig, mulig eller lite sannsynlig. Sjansen er et estimat, regnet ut fra tidligere år. Trykk + på et programområde for å samle ønskene dine.'],
    ],
    en: [
      ['The threshold is the grade average times ten',
       'It shows the points of the last applicant who got a place. If you were above it, you would have got in that year.'],
      ['The darker the dot, the higher the threshold',
       'Each dot is a school. Open it to see its programme areas and how they changed year by year. Large dots filled up most of their programme areas.'],
      ['Enter your grade average to see your chance',
       'The dots take their colour from the chance of a place: likely, possible or unlikely. The chance is an estimate, worked out from earlier years. Press + on a programme area to collect your wishes.'],
    ],
  },
  introCalc: { no: ['4,2 i snitt', '42 poeng'], en: ['4.2 average', '42 points'] },
  introKeys: {
    no: ['ingen venteliste', 'ingen data'],
    en: ['no waiting list', 'no data'],
  },
  introCaveat: {
    no: 'Tallene er historiske og endrer seg hvert år. Fylkene publiserer tall fra ulike inntak, så to fylker kan ikke alltid sammenlignes direkte. Uoffisiell tjeneste: sjekk alltid vilbli.no og fylket ditt før du søker.',
    en: 'These are historical figures and they change every year. Counties publish different intakes, so two counties are not always directly comparable. Unofficial: always check vilbli.no and your own county before applying.',
  },
  introWordsH: { no: 'Ord du møter', en: 'Words you will meet' },
  introWords: {
    no: [
      ['Poenggrense', 'Poengsummen til den siste som fikk plass. Har skolen flere programområder, viser toppen av skolesiden snittet av grensene – radene under viser tallet som gjelder deg.'],
      ['Farge og størrelse på prikkene', 'Fargen er snittet av poenggrensene det siste året skolen har tall for. Størrelsen er hvor stor andel av programområdene som ble fylt opp. Er prikken liten, tok de fleste inn alle søkere.'],
      ['Sjanse', 'Et estimat, regnet ut fra tidligere år. Den regnes mot poenggrensen prognosen venter, og den kan ligge over eller under fjorårets.'],
      ['1., 2. og 3. inntak', 'Tilbudene om skoleplass kommer i runder utover sommeren. Grensen faller ofte fra ett inntak til det neste, fordi plasser blir ledige. Under grensen på skolesiden står det hvilket inntak tallene er fra.'],
      ['Programområde', 'Det du søker på innenfor et utdanningsprogram, for eksempel Musikk eller Dans. Hvert programområde har sin egen poenggrense.'],
      ['SK 3 år', 'Et yrkesfaglig løp som gir studiekompetanse etter tre år. Det har sin egen poenggrense.'],
      ['Ingen venteliste og Fullt', 'Ingen venteliste: alle kvalifiserte søkere fikk plass. Fullt, siste inntatte uten poeng: plassene ble fylt, men den siste som fikk plass, hadde ingen registrerte poeng.'],
      ['Dokumentasjon', 'Inntaket bygger på dokumentasjon, for eksempel ved IB og toppidrett, og ikke på karakterer alene. Da finnes det ingen poenggrense og ingen sjanse. Skolen eller fylket sier hva du må sende inn.'],
      ['Inntaksområde', 'Noen fylker deler inn i inntaksområder, og søkere som bor i skolens område, går foran. Svar på «Hvor bor du?» under karaktersnittet, så tar sjansen hensyn til det.'],
    ],
    en: [
      ['Poenggrense (threshold)', 'The points of the last applicant admitted. Where a school has several programme areas, the top of the school sheet shows the average of their thresholds – the rows below show the figure that applies to you.'],
      ['Colour and size of the dots', 'The colour is the average of the thresholds in the newest year that school has figures for. The size is what share of its programme areas filled up. A small dot means most admitted everyone who applied.'],
      ['Chance', 'An estimate, worked out from earlier years. It is measured against the threshold the forecast expects, which can sit above or below last year’s.'],
      ['1st, 2nd and 3rd intake', 'Offers of a place come in rounds over the summer. The threshold often falls from one intake to the next, as places free up. Under the threshold on each school it says which intake the figures are from.'],
      ['Programme area', 'What you apply for within an education programme, such as Music or Dance. Each programme area has its own threshold.'],
      ['SK 3 år', 'A vocational track that leads to general university admission in three years. It has its own threshold.'],
      ['No waiting list and Filled', 'No waiting list: every qualified applicant got a place. Filled, last admitted without points: the places filled, but the last applicant admitted had no registered points.'],
      ['Documentation', 'Admission rests on documents, for example for IB and elite sport, and not on grades alone. So there is no threshold and no chance. The school or the county says what you must send in.'],
      ['Inntaksområde (catchment)', 'Some counties divide into catchment areas, and applicants living in the school’s area go first. Answer “Where do you live?” under your grade average, and the chance takes it into account.'],
    ],
  },
  introApplyH: { no: 'Slik søker du', en: 'How to apply' },
  introApply: {
    no: 'Du søker på vigo.no innen 1. mars det året du går på 10. trinn, med ønskene i den rekkefølgen du helst vil ha dem. Rådgiveren på skolen din hjelper deg. Vilbli.no har reglene for fylket ditt.',
    en: 'You apply at vigo.no by 1 March of the year you are in 10. trinn (the last year of lower secondary school), with your wishes in the order you prefer them. The rådgiver (counsellor) at your school will help. Vilbli.no has the rules for your county.',
  },
  introAboutH: { no: 'Om tallene og tjenesten', en: 'About the figures and this service' },
  introCta: { no: 'Vis kartet', en: 'Show the map' },
  helpLabel: { no: 'Slik leser du kartet', en: 'How to read this map' },
  langSwitch: { no: 'In English', en: 'På norsk' },
  searchLabel: { no: 'Finn skole', en: 'Find a school' },
  // a place finds the schools there as well as a name does (search.ts)
  searchPh:    { no: 'Søk skole eller sted', en: 'Search school or place' },
  settingsLabel: { no: 'Innstillinger', en: 'Settings' },
  bugSchoolLabel: { no: 'Meld feil på denne skolen', en: 'Report a bug on this school' },
  setTheme:      { no: 'Fargetema', en: 'Theme' },
  setThemeAuto:  { no: 'Automatisk', en: 'Auto' },
  setThemeLight: { no: 'Lyst', en: 'Light' },
  setThemeDark:  { no: 'Mørkt', en: 'Dark' },
  setFont:  { no: 'Tekststørrelse', en: 'Text size' },
  setFontN: { no: 'Normal', en: 'Normal' },
  setFontL: { no: 'Stor', en: 'Large' },
  setFontX: { no: 'Ekstra stor', en: 'Extra large' },
  setColors:    { no: 'Farger', en: 'Colours' },
  setColorsStd: { no: 'Standard', en: 'Standard' },
  setColorsCvd: { no: 'Fargeblindvennlig', en: 'Colour-blind friendly' },
  // the level scope (levelScope) as a remembered choice; the school sheet's
  // own line is the other way in
  setLevelsHint: { no: 'Vg1 er året du søker på når du går på 10. trinn. Vg2 og Vg3 finnes bare der fylket publiserer dem.',
                   en: 'Vg1 is the year you apply for from lower secondary school. Vg2 and Vg3 exist only where the county publishes them.' },
  // the schools that stopped publishing (helpers.ts shownSchools); f is the
  // counties all of whose schools did, already joined
  setStale:     { no: 'Skoler uten nye tall', en: 'Schools without recent figures' },
  setStaleHide: { no: 'Skjul', en: 'Hide' },
  setStaleShow: { no: 'Vis', en: 'Show' },
  setStaleHint: {
    no: (n, y, f) => `${n} skoler har ingen data fra ${y} eller senere` +
      (f ? `, blant dem alle skolene i ${f}, fylker som ikke publiserer poenggrenser i dag.` : '.'),
    en: (n, y, f) => `${n} schools have no figures from ${y} or later` +
      (f ? `, among them every school in ${f}, counties that no longer publish thresholds.` : '.'),
  },
  locBtn:    { no: 'Vis posisjonen min', en: 'Show my position' },
  zoomIn:    { no: 'Zoom inn', en: 'Zoom in' },
  zoomOut:   { no: 'Zoom ut', en: 'Zoom out' },
  viewMap:  { no: 'Kart', en: 'Map' },
  viewList: { no: 'Liste', en: 'List' },
  noMapWebGL: { no: 'Kartet trenger WebGL, som denne nettleseren ikke har. Skolene vises som liste.',
                en: 'The map needs WebGL, which this browser does not have. Schools are shown as a list.' },
  listCount: { no: n => `${n} ${n === 1 ? 'skole' : 'skoler'}, siste publiserte år`,
               en: n => `${n} ${n === 1 ? 'school' : 'schools'}, latest published year` },
  listTitle: { no: (c, f) => `${c} i ${f || 'hele landet'}`, en: (c, f) => `${c} in ${f || 'all of Norway'}` },
  listColSchool: { no: 'Skole', en: 'School' },
  listColVal:    { no: 'Grense', en: 'Threshold' },
  listColValTip: { no: 'Poenggrensen siste publiserte år. Har skolen flere programområder, er tallet snittet av grensene.',
                   en: 'The threshold in the latest published year. Where the school has several programme areas, the figure is the average of their thresholds.' },
  listColDelta:  { no: 'Endring', en: 'Change' },
  // «året før» was untrue for a school that skipped a year: the step is from
  // the previous year it published, the same one the sheet names
  listColDeltaTip: { no: 'Endring fra forrige publiserte år. Vises ikke når de to årene ikke har de samme programområdene.',
                     en: 'Change from the previous published year. Not shown when the two years do not cover the same programme areas.' },
  listColChance: { no: 'Sjanse', en: 'Chance' },
  // ys: the school years the rows forecast, «2026/27 eller 2027/28» over the whole country
  listColChanceTip: { no: (x, ys) => `Estimert sjanse for plass med ${x} i snitt i skoleåret ${ys}`,
                      en: (x, ys) => `Estimated chance of a place with a grade average of ${x} in the ${ys} school year` },
  listOpen:   { no: 'Ingen venteliste', en: 'No waiting list' },
  listOpenTitle: { no: 'Alle kvalifiserte søkere fikk plass siste år – ikke en poenggrense på null.',
                   en: 'Every qualified applicant got a place in the latest year – not a threshold of zero.' },
  listNoData: { no: 'Ingen data', en: 'No data' },
  listBestOf: { no: n => `best av ${n}`, en: n => `best of ${n}` },
  bandWord: { no: b => ({ likely: 'Sannsynlig', possible: 'Mulig', unlikely: 'Lite sannsynlig' })[b],
              en: b => ({ likely: 'Likely', possible: 'Possible', unlikely: 'Unlikely' })[b] },
  listRowAria: { no: s => `Åpne ${s}`, en: s => `Open ${s}` },
  listEmpty: { no: 'Ingen treff med disse filtrene.', en: 'No matches with these filters.' },
  viewLabel: { no: 'Visning', en: 'View' },
  // the list sorts a held-out county's schools against everyone else's, and
  // the note that explains its figures lives on the school sheet, not here
  listHeldOut: { no: f => `${f} oppgir laveste poengsum blant de inntatte, ikke poenggrenser, så tallene derfra kan ikke sammenlignes med de andre.`,
                 en: f => `${f} reports the lowest points among those admitted, not thresholds, so its figures cannot be compared with the rest.` },
  listRounds: { no: 'Fylkene publiserer tall fra ulike inntak, så tallene kan ikke sammenlignes direkte.',
                en: 'Counties publish different intakes – figures are not directly comparable across counties.' },
  calcOpen:  { no: 'Regn ut snittet fra karakterene dine', en: 'Work out the average from your grades' },
  calcTitle: { no: 'Fra karakterer til snitt', en: 'From grades to an average' },
  calcLede:  { no: 'Trykk på karakterene dine. Har du ikke standpunktkarakterer ennå, bruk karakterene fra siste halvår. Fag uten karakter regnes ikke med.',
               en: 'Tap your grades. The subjects are named as on your vitnemål (leaving certificate). Without final grades yet, use your latest term grades. Subjects without a grade are left out.' },
  calcExamHead: { no: 'Eksamen teller like mye som standpunkt. Hopp over hvis du ikke har hatt den ennå.',
                  en: 'Exam grades count as much as standpunkt (teacher-assessed) grades. Skip these if you have not had them yet.' },
  calcSnittTip: { no: 'Snittet av alle tallkarakterene på vitnemålet. Eksamenskarakteren kommer i tillegg til standpunkt i samme fag. Snittet ganger ti er karakterpoengene dine.',
                  en: 'The average of every numeric grade on your vitnemål (leaving certificate). An exam grade counts in addition to the standpunkt grade in the same subject. The average times ten is your grade points.' },
  calcSnitt: { no: 'snitt', en: 'average' },
  calcPoeng: { no: 'karakterpoeng', en: 'grade points' },
  calcEmpty: { no: '–', en: '–' },
  calcUse:   { no: 'Bruk snittet', en: 'Use this average' },
  calcReset: { no: 'Tøm', en: 'Clear' },
  calcNote:  { no: 'Karakterene lagres bare i denne nettleseren.', en: 'Grades are saved only in this browser.' },
  calcGradeAria: { no: (g, f) => `${g} i ${f}`, en: (g, f) => `${g} in ${f}` },
  locDenied: { no: 'Nettleseren har ikke tilgang til posisjonen din.',
               en: 'Location access is blocked in your browser.' },
  // follows locDenied; the kind and the app name come from locHelpKind()
  locHow: {
    no: (k, app) => ({
      iosApp: `Gå til Innstillinger > Apper > ${app} > Posisjon og gi tilgang, og last siden inn på nytt.`,
      iosSafari: 'Gå til Innstillinger > Apper > Safari > Posisjon og velg Spør eller Tillat, og last siden inn på nytt. Stedstjenester må også være på.',
      android: 'Trykk på ikonet til venstre for nettadressen, slå på Posisjon og last siden inn på nytt.',
      chromium: 'Klikk på ikonet til venstre for nettadressen, tillat Posisjon og last siden inn på nytt.',
      firefox: 'Klikk på posisjonsikonet i adressefeltet, fjern blokkeringen og last siden inn på nytt.',
      safariMac: 'Velg Safari > Innstillinger > Nettsteder > Posisjon, og tillat dette nettstedet.',
    })[k] || 'Tillat posisjon for dette nettstedet i innstillingene til nettleseren, og last siden inn på nytt.',
    en: (k, app) => ({
      iosApp: `Go to Settings > Apps > ${app} > Location and allow access, then reload this page.`,
      iosSafari: 'Go to Settings > Apps > Safari > Location and choose Ask or Allow, then reload this page. Location Services must also be on.',
      android: 'Tap the icon to the left of the web address, turn on Location, then reload this page.',
      chromium: 'Click the icon to the left of the web address, allow Location, then reload this page.',
      firefox: 'Click the location icon in the address bar, remove the block, then reload this page.',
      safariMac: 'Choose Safari > Settings > Websites > Location and allow this website.',
    })[k] || "Allow location for this website in your browser's settings, then reload this page.",
  },
  locFail:   { no: 'Fant ikke posisjonen din.', en: 'Could not find your location.' },
  locFar:    { no: 'Ingen av skolene på kartet ligger i nærheten av deg.', en: 'None of the schools on the map are near you.' },
  close:     { no: 'Lukk', en: 'Close' },
  levels: {
    no: {
      Vg1: ['Vg1 – første året', 'Det første av tre år på videregående. Dette er året du søker på når du går på 10. trinn.'],
      Vg2: ['Vg2 – andre året', 'Andre året. Du søker deg hit fra Vg1, som regel på samme skole eller til et yrkesfag som bygger videre.'],
      Vg3: ['Vg3 – tredje året', 'Tredje og siste året på skolen. På yrkesfag går mange ut i lære i stedet.'],
    },
    en: {
      Vg1: ['Vg1 – first year', 'The first of three years of upper secondary. This is the year you apply for from lower secondary school.'],
      Vg2: ['Vg2 – second year', 'The second year. You move up from Vg1, usually at the same school, or to a vocational programme that builds on it.'],
      Vg3: ['Vg3 – third year', 'The third and final year at school. On vocational tracks many take an apprenticeship instead.'],
    },
  },
  contactTitle: { no: 'Send tilbakemelding', en: 'Send feedback' },
  contactKind: { no: 'Hva gjelder det?', en: 'What is it about?' },
  contactKinds: {
    no: { tall: 'Et tall ser feil ut', bilde: 'Feil eller manglende bilde',
          skole: 'En skole mangler eller ligger på feil sted',
          feil: 'Noe i appen virker ikke',
          funksjon: 'Forslag til noe nytt', annet: 'Noe annet' },
    en: { tall: 'A figure looks wrong', bilde: 'Wrong or missing photo',
          skole: 'A school is missing or in the wrong place',
          feil: 'Something in the app does not work',
          funksjon: 'Suggestion for something new', annet: 'Something else' },
  },
  contactSchool:  { no: 'Hvilken skole? *', en: 'Which school? *' },
  contactProgram: { no: 'Programområde', en: 'Programme area' },
  contactYear:    { no: 'År', en: 'Year' },
  contactPhoto:   { no: 'Lenke til et bedre bilde', en: 'Link to a better photo' },
  contactFylke:   { no: 'Fylke', en: 'County' },
  contactMsg:     { no: 'Melding *', en: 'Message *' },
  contactRequired:{ no: '* må fylles ut', en: '* must be filled in' },
  contactEmail:   { no: 'E-postadresse (valgfritt)', en: 'E-mail address (optional)' },
  // the message box's placeholder, by kind
  contactHints: {
    no: {
      tall: 'Skriv gjerne hvilket tall du så og hva du mener det skulle vært.',
      bilde: 'Er bildet av en annen skole, eller mangler det helt?',
      skole: 'Hva heter skolen, og hvor ligger den?',
      feil: 'Hva gjorde du, hva skjedde, og hva ventet du?',
      funksjon: 'Hva skulle du ønske kartet kunne?',
      annet: '',
    },
    en: {
      tall: 'Say which figure you saw and what you think it should be.',
      bilde: 'Is the photo of a different school, or missing entirely?',
      skole: 'What is the school called, and where is it?',
      feil: 'What did you do, what happened, and what did you expect?',
      funksjon: 'What do you wish the map could do?',
      annet: '',
    },
  },
  contactPrivacy: {
    no: 'Meldingen sendes som e-post til den som lager kartet. Uten e-postadresse kan du ikke få svar.',
    en: 'Your message is e-mailed to the person who maintains the map. Without an e-mail address you cannot get a reply.',
  },
  contactSend:    { no: 'Send melding', en: 'Send message' },
  // the bug report's disclosure: what travels with it, listed in the open
  contactCtx:     { no: 'Dette sendes med', en: 'Sent with the report' },
  contactCtxHint: { no: 'Visningen og valgene dine akkurat nå, så feilen kan gjenskapes. Ikke noe bilde.',
                    en: 'Your view and choices right now, so the fault can be reproduced. No picture.' },
  contactSending: { no: 'Sender…', en: 'Sending…' },
  contactSent:    { no: 'Takk! Meldingen er sendt.', en: 'Thank you! Your message is on its way.' },
  contactSentSub: { no: 'Du kan lukke dette vinduet.', en: 'You can close this window.' },
  contactFail: {
    no: 'Kunne ikke sende nå. Teksten din er tatt vare på – prøv igjen om litt.',
    en: 'Could not send just now. Your text is still here – try again in a moment.',
  },
  contactNeedMsg: { no: 'Skriv en melding først.', en: 'Write a message first.' },
  contactNeedSchool: { no: 'Skriv hvilken skole det gjelder.', en: 'Say which school this is about.' },
  contactBadMail: { no: 'E-postadressen ser ikke riktig ut. Rett den, eller la feltet stå tomt.',
                    en: 'That e-mail address does not look right. Fix it, or leave the field empty.' },
  contactLabel:   { no: 'Send tilbakemelding', en: 'Send feedback' },
  fylkeLabel: { no: 'Fylke', en: 'County' },
  allFylker:  { no: 'Hele landet', en: 'All of Norway' },
  roundChip:  { no: r => `${r}. inntak`, en: r => `${ordEn(r)} intake` },
  roundTitle: { no: 'Poenggrensen er poengsummen til den siste søkeren som fikk plass i dette inntaket. Grensen faller mellom inntakene, fordi plasser blir ledige. Tall fra ulike inntak kan ikke sammenlignes direkte.',
                en: 'The threshold is the score of the last applicant admitted in this intake. Thresholds fall between intakes as places free up, so numbers from different intakes are not directly comparable.' },
  roundsMixed: { no: 'Ulike inntak', en: 'Different intakes' },   // stands where «1. inntak» stands
  mixedRounds:{ no: 'Kartet viser fylker med ulike inntak. Grensen faller mellom inntakene, fordi plasser blir ledige, så tallene kan ikke sammenlignes direkte.',
                en: 'The map mixes counties with different intakes. Thresholds fall between intakes as places free up, so the numbers are not directly comparable.' },
  catLabel:   { no: 'Utdanningsprogram', en: 'Education programme' },
  allCats:    { no: 'Alle utdanningsprogram', en: 'All education programmes' },
  scopeCount: { no: n => `${n} ${n === 1 ? 'skole' : 'skoler'}`, en: n => `${n} ${n === 1 ? 'school' : 'schools'}` },
  catNote:    { no: n => `${n} ${n === 1 ? 'skole' : 'skoler'} tilbyr dette`, en: n => `${n} ${n === 1 ? 'school offers' : 'schools offer'} this` },
  legendAll:  { no: 'Snittgrense (siste år)', en: 'Average threshold (latest year)' },
  legendAllTip: { no: 'Fargen er snittet av poenggrensene det siste året skolen har tall for. Poenggrensen er poengene til den siste som fikk plass: karaktersnittet ganger ti.',
                  en: 'The colour is the average of the thresholds in the newest year the school has figures for. A threshold is the points of the last applicant who got a place: the grade average times ten.' },
  legendChanceTip: { no: 'Sjansen for plass på det programområdet på skolen der den er best. Den er et estimat og regnes mot poenggrensen prognosen venter, som kan ligge over eller under fjorårets.',
                     en: 'The chance of a place at the school’s programme area where it is best. It is an estimate, measured against the threshold the forecast expects, which can sit above or below last year’s.' },
  legendPrivTip: { no: 'Private skoler har eget inntak og offentliggjør ikke poenggrenser.',
                   en: 'Private schools run their own intake and do not publish thresholds.' },
  legendSize: { no: 'Størrelsen viser hvor stor andel av programområdene som ble fylt opp',
                en: 'Marker size shows what share of the programme areas filled up' },
  tipMedian:  { no: (v, n, tot) => `Snitt <b>${v}</b> poeng<br>${n} av ${tot} programområde${tot === 1 ? '' : 'r'} ble fylt opp`,
                en: (v, n, tot) => `Average <b>${v}</b> points<br>${n} of ${tot} programme area${tot === 1 ? '' : 's'} filled up` },
  // the same line where the county does not say which programmes filled (HELD_OUT)
  tipMeanOnly: { no: (v, tot) => `Snitt <b>${v}</b> poeng for ${tot} programområde${tot === 1 ? '' : 'r'}`,
                 en: (v, tot) => `Average <b>${v}</b> points over ${tot} programme area${tot === 1 ? '' : 's'}` },
  tipMostlyOpen: { no: 'Men de fleste programområdene hadde ingen venteliste',
                   en: 'But most programme areas had no waiting list' },
  tipTop:     { no: 'Høyest:', en: 'Highest:' },
  scopeAll:   { no: 'Vis alle utdanningsprogram', en: 'Show all education programmes' },
  heroTypical:{ no: 'Poenggrense', en: 'Threshold' },
  // what a hero figure covers: «alle programområder på Vg1 i 2026». The level is
  // said here once rather than on every row under it; vg1: only Vg1 is shown
  heroScope: { no: (scope, y, vg1) => `${scope}${vg1 ? ' på Vg1' : ''}${y ? ` i ${y}` : ''}`,
               en: (scope, y, vg1) => `${scope}${vg1 ? ' at Vg1' : ''}${y ? ` in ${y}` : ''}` },
  heroFor: { no: (what, scope) => `${what} for ${scope}`, en: (what, scope) => `${what} for ${scope}` },
  heroMeanOf: { no: (lo, hi) => `Snitt av grensene ${lo}–${hi}`, en: (lo, hi) => `Average of thresholds ${lo}–${hi}` },
  heroTypicalAll: { no: 'alle programområder', en: 'all programme areas' },
  // the figure covers some of the areas only: the others had no poenggrense
  heroTypicalSome: { no: (k, n) => `${k} av ${n} programområder`, en: (k, n) => `${k} of ${n} programme areas` },
  legendCat:  { no: c => `${CATS[c].no} (siste år)`, en: c => `${CATS[c].en} (latest year)` },
  // a held-out county publishes no fill state, so its dots cannot carry the
  // share the size legend describes: they take a dashed ring and this line
  legendHeldOut: { no: f => `Stiplet ring: ${f} oppgir ikke om programområdene ble fylt opp`,
                   en: f => `Dashed ring: ${f} does not report whether the programme areas filled up` },
  /* ---- private schools: an info page, no thresholds (private.ts) ---- */
  legendPriv: { no: 'Privat skole', en: 'Private school' },
  setPrivate: { no: 'Private skoler', en: 'Private schools' },
  setPrivateHint: {
    no: n => `${n} private skoler har eget inntak. De vises med informasjon om skolen, uten poenggrenser.`,
    en: n => `${n} private schools run their own intake. They are shown with information about the school, without thresholds.` },
  privChip: { no: 'Privat skole', en: 'Private school' },
  privTip: { no: 'Privat skole med eget inntak', en: 'Private school with its own intake' },
  privTipProgs: {
    no: n => `${n} utdanningsprogram`,
    en: n => `${n} education programme${n === 1 ? '' : 's'}` },
  privTipHint: { no: 'Trykk for å se informasjon om skolen', en: 'Open for information about the school' },
  privApplyH: { no: 'Søknad og inntak', en: 'Applying and intake' },
  // the sheet's opening notice: what a public school's sheet has that this one
  // lacks, and why
  privNoteH: { no: 'Ingen poenggrense for denne skolen.', en: 'No admission threshold for this school.' },
  privNote: {
    no: 'Private skoler har eget inntak og offentliggjør ikke poenggrenser. Derfor står det ingen poenggrense, utvikling eller sjanse for plass her, slik det gjør for de offentlige skolene. Du finner i stedet det skolen selv opplyser om søknad, inntak og priser.',
    en: 'Private schools run their own intake and do not publish thresholds. That is why there is no threshold, trend or chance of a place here, as there is for public schools. Instead you find what the school itself states about applying, intake and prices.' },
  // what decides when a school has more applicants than places, by the
  // classes of tools/private_schools.py ranking()
  privRankLabel: { no: 'Inntaket bygger på', en: 'Admission is based on' },
  privRank: {
    no: k => ({ 'grades': 'karakterer', 'grades+sport': 'karakterer og idrettslig vurdering',
      'grades+audition': 'karakterer og opptaksprøve', 'need': 'dokumentert behov for tilrettelagt opplæring',
      'assessment': 'skolens helhetsvurdering', 'priority': 'skolens prioriteringsregler' })[k],
    en: k => ({ 'grades': 'grades', 'grades+sport': 'grades and a sport assessment',
      'grades+audition': 'grades and an audition', 'need': 'a documented need for adapted teaching',
      'assessment': 'the school’s overall assessment', 'priority': 'the school’s priority rules' })[k] },
  privChannelLabel: { no: 'Søknad', en: 'Application' },
  privChannel: {
    no: k => ({ school: 'skolens eget søknadsskjema', vigo: 'vigo.no', both: 'vigo.no og skolens eget søknadsskjema' })[k],
    en: k => ({ school: 'the school’s own form', vigo: 'vigo.no', both: 'vigo.no and the school’s own form' })[k] },
  privDeadlineLabel: { no: 'Søknadsfrist', en: 'Deadline' },
  privDate: {
    no: (d, m) => `${d}. ${['januar', 'februar', 'mars', 'april', 'mai', 'juni'][m - 1]}`,
    en: (d, m) => `${d} ${['January', 'February', 'March', 'April', 'May', 'June'][m - 1]}` },
  privRolling: { no: d => `${d}, deretter løpende inntak`, en: d => `${d}, then rolling intake` },
  privRules: { no: 'Skolens inntaksreglement', en: 'The school’s admission rules' },
  // the school's own price, in the unit it states it in (tools/private_schools.py fee())
  privFeeLabel: { no: 'Skolepenger', en: 'School fees' },
  privFeeNone: { no: 'Ingen skolepenger', en: 'No school fees' },
  privFee: {
    no: (amount, per, months, year, extra) => `${amount} kr ${({ year: 'per år', month: 'per måned', semester: 'per halvår' })[per]}` +
      `${months ? ` i ${months} måneder` : ''}${year ? ` (${year})` : ''}${extra ? ', pluss kostnader til idrett' : ''}`,
    en: (amount, per, months, year, extra) => `NOK ${amount} ${({ year: 'per year', month: 'per month', semester: 'per half-year' })[per]}` +
      `${months ? ` for ${months} months` : ''}${year ? ` (${year})` : ''}${extra ? ', plus sports costs' : ''}` },
  privBoardLabel: { no: 'Internat', en: 'Boarding' },
  privBoard: {
    no: (amount, per, year, from, meals) => `${from ? 'fra ' : ''}${amount} kr ${per === 'year' ? 'per år' : 'per måned'}` +
      `${year ? ` (${year})` : ''}${meals ? `, pluss kost ${meals} kr ${per === 'year' ? 'per år' : 'per måned'}` : ''}`,
    en: (amount, per, year, from, meals) => `${from ? 'from ' : ''}NOK ${amount} ${per === 'year' ? 'per year' : 'per month'}` +
      `${year ? ` (${year})` : ''}${meals ? `, plus meals NOK ${meals} ${per === 'year' ? 'per year' : 'per month'}` : ''}` },
  privFeeSrc: { no: 'Skolens priser', en: 'The school’s prices' },
  privOfferH: { no: y => `Tilbud og elevtall ${y}`, en: y => `Programmes and pupils ${y}` },
  privPupils: { no: n => `${n} elever`, en: n => `${n} pupils` },
  privPupilsVg1: { no: n => `${n} elever på Vg1`, en: n => `${n} pupils in Vg1` },
  privTotal: { no: n => `${n} elever på hele skolen, Vg1–Vg3`, en: n => `${n} pupils in the whole school, Vg1–Vg3` },
  privNoPupils: { no: y => `Utdanningsdirektoratet har ingen elevtall for skolen for ${y}.`, en: y => `The Directorate for Education has no pupil counts for this school for ${y}.` },
  privPupilSrc: { no: y => `Kilde: Utdanningsdirektoratet, elever per 1. oktober ${y}.`, en: y => `Source: the Directorate for Education, pupils as of 1 October ${y}.` },
  privFigH: { no: 'Søkertall', en: 'Applicants' },
  privApplicants: {
    no: (n, p) => p ? `${n} søkere til ${p} plasser` : `${n} søkere`,
    en: (n, p) => p ? `${n} applicants for ${p} places` : `${n} applicants` },
  privFigNote: {
    no: 'Søkertall slik skolen selv eller en avis har oppgitt dem. Mange søker flere skoler, så tallene viser ikke sjansen for å få plass.',
    en: 'Applicant counts as the school itself or a newspaper has stated them. Many pupils apply to several schools, so the counts do not show the chance of a place.' },
  legendOpen: { no: 'Ingen venteliste – alle kvalifiserte søkere fikk plass', en: 'No waiting list – all qualified applicants got a place' },
  legendNone: { no: 'Ingen data', en: 'No data' },
  fortrinnTitle: {
    no: 'Fortrinnsrett: søkere med lovfestet rett (bl.a. behov for spesialundervisning) tas inn utenom poengkonkurransen. Derfor finnes det ingen poenggrense.',
    en: 'Priority right (fortrinnsrett): applicants with a statutory right (e.g. special educational needs) are admitted outside the points competition, so no threshold exists.',
  },
  pts:        { no: 'poeng', en: 'points' },
  allIn:      { no: 'Ingen venteliste', en: 'No waiting list' },
  // A 0,0 is not a threshold anyone could miss and not "everyone got in"
  // either: the counties print it as its own state. Innlandet's legend —
  // "der det er merket med «0» er det ikke ledige plasser, men siste inntatte
  // har ingen poeng" — is the wording this follows.
  noPoints:   { no: 'Fullt – siste inntatte uten poeng', en: 'Filled – last admitted had no points' },
  // the 68px value column and the list chip: the full phrase rides in the title
  noPointsShort: { no: 'Fullt', en: 'Filled' },
  zeroMix:    { no: (z, o) => `${z} fullt uten poeng, ${o} ingen venteliste`,
                en: (z, o) => `${z} filled without points, ${o} no waiting list` },
  // Buskerud's three footnotes, in the county's words; n is the number of
  // asterisks on the cell (1 YSK, 2 musikk, dans og drama, 3 toppidrett)
  // fig: the row prints a figure this year; a row that reads «Ingen venteliste»
  // has no poenggrense to call a guide, so the second sentence is left out
  guideRow: {
    no: (n, fig = true) => (n === 1 ? 'Elevene tas inn etter en kombinasjon av intervju og karakterer.'
                                    : 'Inntil 50 % av elevene tas inn etter en kombinasjon av ferdighet og karakterer.')
                           + (fig ? ' Poenggrensen er kun veiledende.' : ''),
    en: (n, fig = true) => (n === 1 ? 'Pupils are admitted on a combination of interview and grades.'
                                    : 'Up to 50% of the pupils are admitted on a combination of skill and grades.')
                           + (fig ? ' The threshold is only a guide.' : ''),
  },
  guideRowNoChance: { no: 'Derfor vises ingen sjanse.', en: 'So no chance is shown.' },
  noHist:     { no: 'Ingen historikk', en: 'No history' },
  noHistTitle:{ no: 'Programområdet har aldri hatt en publisert poenggrense her, så det finnes ingen prognose å bygge på.',
                en: 'This programme area has never had a published threshold here, so there is nothing to forecast from.' },
  lowHist:    { no: 'lite historikk', en: 'little history' },
  // a newest step larger than meta.jump_points (the forecast's j): flagged on
  // the row, and the forecast's spread is already wider for it
  jumpFlag:   { no: 'Uvanlig endring', en: 'Unusual change' },
  jumpTitle:  {
    no: (a, ya, b, yb, d, fc = true) => `Poenggrensen gikk fra ${a} i ${ya} til ${b} i ${yb}, en endring på ${d} poeng. Så store hopp er uvanlige. Sjekk kilden før du stoler på tallet.${fc ? ' Prognosen regner derfor med større usikkerhet her.' : ''}`,
    en: (a, ya, b, yb, d, fc = true) => `The threshold went from ${a} in ${ya} to ${b} in ${yb}, a change of ${d} points. Jumps that large are unusual. Check the source before you rely on the figure.${fc ? ' The forecast allows for more uncertainty here.' : ''}`,
  },
  noPointsTitle: {
    no: 'Programområdet ble fylt opp, men den siste som kom inn hadde ingen poeng registrert. Alle søkere med poeng fikk plass.',
    en: 'The programme area filled up, but the last applicant admitted had no registered points. Everyone with points got a place.',
  },
  // the official state is fortrinnsrett; "Fortrinn" alone is not Udir's word and
  // contradicted the badge and the tooltip on the very same row
  priority:   { no: 'Fortrinnsrett', en: 'Priority right' },
  docAdm:     { no: 'Inntak etter dokumentasjon', en: 'By documentation' },
  docAdmShort:{ no: 'Dokumentasjon', en: 'Documentation' },
  docTitle:   { no: 'Inntak på grunnlag av dokumentasjon (f.eks. IB eller toppidrett) – ingen poenggrense.',
                en: 'Admission on documented grounds (e.g. IB or elite sport) – no points threshold.' },
  tipNoData:  { no: y => `Ingen data for ${y}`, en: y => `No data for ${y}` },
  tipStale:   { no: y => `Ingen data etter ${y}`, en: y => `No data after ${y}` },
  staleChip:  { no: y => `Ingen data etter ${y}`, en: y => `No data after ${y}` },
  staleTitle: { no: 'Fylket har ikke publisert tall for denne skolen de siste årene. Historikken under er den siste som finnes.',
                en: 'The county has not published figures for this school in recent years. The history below is the last there is.' },
  introData:  { no: 'Last ned hele datasettet (JSON).', en: 'Download the whole dataset (JSON).' },
  // Anyone checking a figure should be able to get to the sources, the code
  // that reads them and the notes on how they are cleaned up — and to know
  // who stands behind the numbers. The link carries all three.
  introRepo:  { no: a => `Kode, data og dokumentasjon av hvordan tallene hentes inn og behandles ligger åpent på ${a}.`,
                en: a => `The code, the data and the write-up of how the figures are collected and processed are open on ${a}.` },
  // The technical report is the formal account — data semantics, model,
  // validation — for anyone who wants more than the tooltips give.
  introReport:{ no: a => `Metoden, modellen og valideringen er beskrevet i ${a}.`,
                en: a => `The method, the model and the validation are written up in ${a}.` },
  introReportLink: { no: 'den tekniske rapporten (på engelsk)', en: 'the technical report' },
  introCredit:{ no: 'Uoffisiell tjeneste laget av Abshalom Dayan. Koden har lisensen MIT, dataene NLOD 2.0.',
                en: 'Unofficial service by Abshalom Dayan. The code is licensed MIT, the data NLOD 2.0.' },
  introPrivacy: { no: 'Personvern: karaktersnittet ditt og hvor du bor, lagres bare i nettleseren din. Posisjonen brukes én gang og sendes ikke videre. Besøk telles uten informasjonskapsler (Vercel Web Analytics).',
                  en: 'Privacy: your grade average and where you live are stored only in your browser. Your position is used once and never sent. Visits are counted without cookies (Vercel Web Analytics).' },
  fylkeNoData: { no: '(ingen data)', en: '(no data)' },
  fylkeNoRecent: { no: '(uten nye tall)', en: '(no recent figures)' },
  listAnd:    { no: ' og ', en: ' and ' },
  mergedNote: { no: (from, y, n) => n === 1 ? `${from} gikk inn i denne skolen i ${y}. Tall før ${y} er fra den skolen.` : `${from} ble slått sammen til denne skolen i ${y}. Tall før ${y} er fra disse skolene.`,
                en: (from, y, n) => n === 1 ? `${from} became part of this school in ${y}. Figures before ${y} come from that school.` : `${from} were merged into this school in ${y}. Figures before ${y} come from those schools.` },
  formerCountyNote: { no: (ys, f) => `Tallene for ${ys} er fra ${f} fylkeskommune: skolen hørte til ${f} da.`,
                      en: (ys, f) => `The figures for ${ys} are from ${f} county: the school belonged to ${f} then.` },
  formerNameNote: { no: (now, was) => `${now} het tidligere ${was}, med samme kode i Udirs register. Tallene fra før navnebyttet står under det nye navnet.`,
                    en: (now, was) => `${now} was earlier called ${was}, under the same code in Udir's register. Figures from before the renaming are shown under the new name.` },
  uncertainNote: { no: y => `Tallene for ${y} er usikre: to publikasjoner fra fylket oppgir ulike verdier.`,
                   en: y => `The figures for ${y} are uncertain: two county publications give different values.` },
  // ys: the years, already listed; r: their round (null: not stated); R: the
  // county's own round (null: not stated)
  roundYearNote: { no: (ys, r, R) => !r ? `Fylket oppgir ikke hvilket inntak tallene for ${ys} er fra, så de kan ikke sammenlignes direkte med de andre årene.`
                     : !R ? `Tallene for ${ys} er fra ${r}. inntak. For de andre årene oppgir ikke fylket inntaket, så årene kan ikke sammenlignes direkte.`
                     : +r > +R ? `Tallene for ${ys} er fra ${r}. inntak, ikke samme inntak som de andre årene – flere kom inn, så grensene ligger lavere.`
                     : `Tallene for ${ys} er fra ${r}. inntak, ikke samme inntak som de andre årene – færre hadde fått plass, så grensene ligger gjerne høyere.`,
                   en: (ys, r, R) => !r ? `The county does not state which intake the figures for ${ys} are from, so they cannot be compared directly with the other years.`
                     : !R ? `The figures for ${ys} are from the ${ordEn(r)} intake. For the other years the county does not state the intake, so the years cannot be compared directly.`
                     : +r > +R ? `The figures for ${ys} are from the ${ordEn(r)} intake, not the same intake as the other years – more applicants were admitted, so the thresholds sit lower.`
                     : `The figures for ${ys} are from the ${ordEn(r)} intake, not the same intake as the other years – fewer applicants had been admitted, so the thresholds tend to sit higher.` },
  reprintNote: { no: ys => `Tallene for ${ys} er hentet fra en gjengivelse av fylkets tabell et annet sted (avis, masteroppgave eller dokumentarkiv), fordi fylkets eget dokument ikke lenger er å finne.`,
                 en: ys => `The figures for ${ys} are taken from a copy of the county's table printed elsewhere (a newspaper, a thesis or a document archive), because the county's own document can no longer be found.` },
  decodedNote: { no: ys => `Tallene for ${ys} er regnet ut av Poengkart: fylket skrev hvert tall med et tillegg i hele hundre, og tillegget er trukket fra. Fylket har ikke forklart tillegget.`,
                 en: ys => `The figures for ${ys} were worked out by Poengkart: the county printed each figure with an addition in whole hundreds, and the addition has been subtracted. The county has not explained the addition.` },
  supplementNote: { no: ys => `Fylket skrev tallene for ${ys} med fylkestillegget på 800 poeng lagt til. Poengkart har trukket det fra. Landslinjene hadde ikke tillegget.`,
                    en: ys => `The county printed the figures for ${ys} with its county supplement of 800 points added, and Poengkart has subtracted it. The national programmes (landslinjer) carried no supplement.` },
  lowestAdmittedNote: { no: ys => `Tallene for ${ys} er laveste poengsum blant de inntatte. Fylket oppgir ikke om alle søkerne fikk plass, så et lavt tall kan bety at alle kom inn.`,
                        en: ys => `The figures for ${ys} are the lowest points among those admitted. The county does not say whether every applicant got a place, so a low figure may mean everyone got in.` },
  closeAria:  { no: 'Lukk skoledetaljer', en: 'Close school details' },
  // x: the cluster's mix when points are entered, so the label says what the ring shows
  clusterAria: { no: (n, x, place, also = '') => `${n} skole${n === 1 ? '' : 'r'}${place ? ` i ${place}` : ' i dette området'}.` + (also && ` ${also}`) + (x ? ` Best sjanse: ${x.likely} sannsynlig, ${x.possible} mulig, ${x.unlikely} lite sannsynlig${x.none ? `, ${x.none} uten prognose` : ''}.` : '') + ' Trykk for å zoome inn.',
                 en: (n, x, place, also = '') => `${n} school${n === 1 ? '' : 's'}${place ? ` in ${place}` : ' in this area'}.` + (also && ` ${also}`) + (x ? ` Best chance: ${x.likely} likely, ${x.possible} possible, ${x.unlikely} unlikely${x.none ? `, ${x.none} without a forecast` : ''}.` : '') + ' Press to zoom in.' },
  clusterMore:   { no: k => `${k} m.fl.`, en: k => `${k} and more` },
  // how many of a cluster's schools are private; said straight after its number (clusterAria's `also`)
  clusterAlsoPriv: { no: n => n === 1 ? 'Én av dem er en privat skole.' : `${n} av dem er private skoler.`, en: n => n === 1 ? 'One of them is a private school.' : `${n} of them are private schools.` },
  clusterPrivAria: { no: (n, place) => `${n} private skoler${place ? ` i ${place}` : ' i dette området'}. Trykk for å zoome inn.`,
                     en: (n, place) => `${n} private schools${place ? ` in ${place}` : ' in this area'}. Press to zoom in.` },
  markerAria: { no: (n, v) => `${n}. ${v}. Trykk for å se detaljer.`, en: (n, v) => `${n}. ${v}. Press to open details.` },
  gone:       { no: 'Utgått', en: 'Discontinued' },
  tipPrograms:{ no: (n, span) => `${n} programområde${n === 1 ? '' : 'r'}, ${span}`, en: (n, span) => `${n} programme area${n === 1 ? '' : 's'}, ${span}` },
  roundUnknown: { no: 'inntak ikke oppgitt', en: 'intake not stated' },
  roundUnknownTitle: { no: 'Fylket oppgir ikke hvilket inntak tallene er fra. Grensen faller mellom inntakene, så tallene kan ikke sammenlignes direkte med fylker som oppgir inntaket.',
                       en: 'This county does not state which intake the figures are from. Thresholds fall between intakes, so they cannot be compared directly with counties that do state it.' },
  oneYearOnly: { no: y => `Fylket publiserer bare ${y} – ingen trend ennå`, en: y => `This county publishes ${y} only – no trend yet` },
  bootFail:   { no: 'Kartet kunne ikke lastes', en: 'The map could not be loaded' },
  bootFailSub:{ no: 'Fikk ikke lastet datasettet. Sjekk nettforbindelsen og prøv igjen.',
                en: 'The dataset could not be loaded. Check your connection and try again.' },
  bootRetry:  { no: 'Prøv igjen', en: 'Try again' },
  bootLoading:{ no: 'Laster kartet …', en: 'Loading the map …' },
  bootFailApp:{ no: 'Noe gikk galt da kartet skulle bygges. Prøv å laste siden på nytt.',
                en: 'Something went wrong while building the map. Try reloading the page.' },
  sideLabel:  { no: 'Skoledetaljer', en: 'School details' },
  langLabel:  { no: 'Språk', en: 'Language' },
  pageTitle:  { no: 'Poengkart – poenggrenser for videregående skole',
                en: 'Poengkart – admission thresholds for Norwegian upper secondary schools' },
  tipHint:    { no: 'Trykk for å se trender og detaljer', en: 'Open for trends and details' },
  tipAllOpen: { no: y => `Alle programområder: ingen venteliste i ${y}`, en: y => `All programme areas: no waiting list in ${y}` },
  heroDelta:  { no: y => `Endring fra ${y}`, en: y => `Change vs ${y}` },
  // the step is withheld where the two means are over different programme
  // areas (meanStep): the label keeps «Endring fra» so the «—» has a subject
  heroDeltaMixed: { no: y => `Endring fra ${y}: ulike programområder`, en: y => `Change vs ${y}: different programme areas` },
  deltaMixedTip: {
    no: (y0, y1) => `Snittet for ${y0} og snittet for ${y1} gjelder ikke de samme programområdene, så endringen vises ikke.`,
    en: (y0, y1) => `The ${y0} and ${y1} averages are not over the same programme areas, so no change is shown.`,
  },
  heroDeltaBasis: {
    no: 'Forskjellen mellom de to siste punktene på snittlinjen i grafen under.',
    en: 'The difference between the last two points on the average line below.',
  },
  // Said wherever a mean is printed, because a mean over the few programmes
  // that filled up says nothing about the many that did not.
  mostlyOpenNote: {
    no: (o, tot, y, n) => `${o} av ${tot} programområder hadde ingen venteliste i ${y}. `
      + `Snittet gjelder bare ${n === 1 ? 'det ene programområdet' : `de ${n}`} som hadde en poenggrense.`,
    en: (o, tot, y, n) => `${o} of ${tot} programme areas had no waiting list in ${y}. `
      + `The average covers only ${n === 1 ? 'the one' : `the ${n}`} that had a threshold.`,
  },
  linkNotFound: { no: n => `Fant ikke «${n}» i kartet.`, en: n => `Could not find “${n}” on the map.` },
  photoCredit: { no: c => `Foto: ${c}`, en: c => `Photo: ${c}` },
  searchCounty: { no: f => `Vis ${f} på kartet`, en: f => `Show ${f} on the map` },
  // The chart draws only the programme areas that HAVE a poenggrense, so its
  // count is normally smaller than the hero's row count right above it. Name
  // the denominator instead of printing a bare, contradicting number.
  // "har hatt … i 2020–2026": the count is over the chart's whole window, and
  // the present tense read as this year's count beside the hero's caveat
  chartSubAll:  { no: (n, tot, span) => (n === tot ? `${n} ${n === 1 ? 'programområde' : 'programområder'} har hatt poenggrense i ${span}. Blå linje er snittet.`
                                                   : `${n} av ${tot} programområder har hatt poenggrense i ${span}. Blå linje er snittet.`),
                  en: (n, tot, span) => (n === tot ? `${n} programme area${n === 1 ? ' has' : 's have'} had a threshold in ${span}. The blue line is the average.`
                                                   : `${n} of ${tot} programme areas ${n === 1 ? 'has' : 'have'} had a threshold in ${span}. The blue line is the average.`) },
  chartSubCat:  { no: (n, tot, span) => (n === tot ? `${n} ${n === 1 ? 'programområde' : 'programområder'} i utdanningsprogrammet har hatt poenggrense i ${span}. Blå linje er snittet.`
                                                   : `${n} av ${tot} programområder i utdanningsprogrammet har hatt poenggrense i ${span}. Blå linje er snittet.`),
                  en: (n, tot, span) => (n === tot ? `${n} programme area${n === 1 ? ' has' : 's have'} had a threshold in this programme in ${span}. The blue line is the average.`
                                                   : `${n} of ${tot} programme areas in this programme ${n === 1 ? 'has' : 'have'} had a threshold in ${span}. The blue line is the average.`) },
  // a held-out county's figures are not poenggrenser (its source never says
  // whether a programme area filled up), so the caption says "tall", not
  // "poenggrense" — the note above the chart explains why
  chartSubAllHeld: { no: (n, tot, span) => (n === tot ? `${n} ${n === 1 ? 'programområde' : 'programområder'} har tall i ${span}. Blå linje er snittet.`
                                                      : `${n} av ${tot} programområder har tall i ${span}. Blå linje er snittet.`),
                     en: (n, tot, span) => (n === tot ? `${n} programme area${n === 1 ? ' has' : 's have'} figures in ${span}. The blue line is the average.`
                                                      : `${n} of ${tot} programme areas have figures in ${span}. The blue line is the average.`) },
  chartSubCatHeld: { no: (n, tot, span) => (n === tot ? `${n} ${n === 1 ? 'programområde' : 'programområder'} i utdanningsprogrammet har tall i ${span}. Blå linje er snittet.`
                                                      : `${n} av ${tot} programområder i utdanningsprogrammet har tall i ${span}. Blå linje er snittet.`),
                     en: (n, tot, span) => (n === tot ? `${n} programme area${n === 1 ? ' has' : 's have'} figures in this programme in ${span}. The blue line is the average.`
                                                      : `${n} of ${tot} programme areas in this programme have figures in ${span}. The blue line is the average.`) },
  chartSubProg: { no: 'Hule punkter betyr at det ikke var noen poenggrense.', en: 'Hollow dots mean there was no threshold.' },
  chartNoPoints: { no: 'Ingen poenggrense å tegne for dette utvalget – alle som søkte, fikk plass, eller inntaket gikk på fortrinnsrett eller dokumentasjon.',
                   en: 'No threshold to plot for this selection – everyone who applied got a place, or admission went by priority right or documentation.' },
  officialName: { no: n => `Offisielt navn (Udir): ${n}`, en: n => `Official register name: ${n}` },
  oldHidden: {
    no: n => n === 1 ? '1 programområde uten tall fra de siste to årene er skjult – vis det'
                     : `${n} programområder uten tall fra de siste to årene er skjult – vis dem`,
    en: n => n === 1 ? '1 programme area with no figures from the last two years is hidden – show it'
                     : `${n} programme areas with no figures from the last two years are hidden – show them`,
  },
  oldShown: { no: 'Skjul programområder uten nye tall',
              en: 'Hide programme areas without recent figures' },
  levelsHidden: {
    no: n => n === 1 ? '1 programområde på Vg2 eller Vg3 er skjult – vis det'
                     : `${n} programområder på Vg2 og Vg3 er skjult – vis dem`,
    en: n => n === 1 ? '1 programme area at Vg2 or Vg3 is hidden – show it'
                     : `${n} programme areas at Vg2 and Vg3 are hidden – show them`,
  },
  levelsShown: { no: 'Vis bare Vg1', en: 'Show Vg1 only' },
  levelsSumLabel: { no: 'Trinn', en: 'Levels' },
  levelsChipAll: { no: 'Vg1–Vg3', en: 'Vg1–Vg3' },
  levelsChipTitle: { no: 'Kartet viser bare Vg1 – året du søker på når du går på 10. trinn. Trykk for å ta med Vg2 og Vg3.',
                     en: 'The map shows Vg1 only – the year you apply for from lower secondary school. Press to include Vg2 and Vg3.' },
  levelsChipOnlyTitle: { no: 'Kartet viser bare Vg1 – året du søker på når du går på 10. trinn. Vg2 og Vg3 er ikke publisert her.',
                         en: 'The map shows Vg1 only – the year you apply for from lower secondary school. Vg2 and Vg3 are not published here.' },
  levelsSaidAll: { no: 'Kartet viser nå Vg1, Vg2 og Vg3', en: 'The map now shows Vg1, Vg2 and Vg3' },
  levelsSaidVg1: { no: 'Kartet viser nå bare Vg1', en: 'The map now shows Vg1 only' },
  levelsChipAllTitle: { no: 'Kartet viser Vg1, Vg2 og Vg3, og påbygging der fylket publiserer det. Trykk for å vise bare Vg1.',
                        en: 'The map shows Vg1, Vg2 and Vg3, and påbygging where the county publishes it. Press to show Vg1 only.' },
  notOffered: { no: 'tilbys ikke her', en: 'not offered here' },
  vigoMaxWishes: { no: 'Vigo-søknaden har plass til ti ønsker – lista er full.',
                   en: 'A vigo application has room for ten wishes – your list is full.' },
  vigoMaxProgs: { no: 'Til Vg1 kan du søke på inntil tre ulike utdanningsprogram.',
                  en: 'For Vg1 you can apply to at most three different education programmes.' },
  chartKeys:  { no: 'Bruk piltastene for å se tallene år for år.', en: 'Use the arrow keys to read the figures year by year.' },
  chartData:  { no: 'Tall år for år', en: 'Figures year by year' },
  chartDataCols: { no: ['År', 'Tall'], en: ['Year', 'Figure'] },
  midLabel:   { no: 'snitt', en: 'avg' },
  series:     { no: n => n === 1 ? 'programområde' : 'programområder', en: n => n === 1 ? 'programme area' : 'programme areas' },
  website:    { no: 'Nettside', en: 'Website' },
  recordTitle:{ no: 'Alle tall, år for år', en: 'Every figure, year by year' },
  wiki:       { no: 'Wikipedia', en: 'Wikipedia' },
  chartTitle: { no: 'Poenggrensen år for år', en: 'The threshold year by year' },
  countyLink: { no: f => `Alle skoler i ${f}`, en: f => `All schools in ${f}` },
  srcTitle: { no: 'Kilder', en: 'Sources' },
  srcNoteLink: { no: 'Meld fra om feil', en: 'Report an error' },
  srcShort: { no: 'Uoffisiell tjeneste. Tallene kan inneholde feil.', en: 'Unofficial service. The figures may contain errors.' },
  srcNote: {
    no: 'Kilder: fylkeskommunene i Agder, Akershus, Buskerud, Innlandet, Møre og Romsdal, Nordland, Rogaland, Telemark, Trøndelag, Vestfold og Vestland, Oslo kommune og vilbli.no (poenggrenser; for noen eldre år aviser og arkiver som gjenga fylkets tabell), NSR/Udir (skoler), Kartverket (geokoding), Wikimedia Commons og skolenes egne nettsider (bilder). Inntaket varierer mellom fylkene og er merket på hver skole. Tallene er lest maskinelt fra fylkenes publikasjoner, eller skrevet av for hånd der tabellen bare finnes som bilde eller kopi.',
    en: 'Sources: the county authorities of Agder, Akershus, Buskerud, Innlandet, Møre og Romsdal, Nordland, Rogaland, Telemark, Trøndelag, Vestfold and Vestland, the City of Oslo and vilbli.no (thresholds; for some older years, newspapers and archives that reprinted the county’s table), NSR/Udir (schools), Kartverket (geocoding), Wikimedia Commons and school websites (photos). The intake differs by county and is labelled on every school. The figures are read by machine from the county publications, or typed by hand where the table survives only as an image or a copy.',
  },
  noMatch:    { no: 'Ingen treff', en: 'No matches' },
  prioBadge:  { no: 'fortrinnsrett', en: 'priority right' },
  // ----- chance of a place: the forecast in data/model.json (tools/model.py) -----
  ptsLabel:   { no: 'Karaktersnittet ditt', en: 'Your grade average' },
  ptsPh:      { no: 'f.eks. 4,25', en: 'e.g. 4.25' },
  ptsClear:   { no: 'Fjern karaktersnittet', en: 'Clear your grade average' },
  ptsGo:      { no: 'Vis sjansen for plass', en: 'Show the chance of a place' },
  ptsBad: {
    no: 'Skriv et karaktersnitt mellom 1 og 6 – for eksempel 4,25.',
    en: 'Enter a grade average between 1 and 6 – for example 4.25.',
  },
  // a figure ten or a hundred times an average (points typed, a separator that
  // did not register) is asked about, never corrected: the reader presses the
  // question to accept it
  ptsNotAvg: { no: x => `${x} er ikke et karaktersnitt.`, en: x => `${x} is not a grade average.` },
  ptsMeant:  { no: a => `Mente du ${a}?`, en: a => `Did you mean ${a}?` },
  // under an accepted average: the figures beside it are karakterpoeng
  ptsBridgeTip: { no: 'Poenggrensene er oppgitt i karakterpoeng: karaktersnittet ganger ti.',
                  en: 'Thresholds are given in grade points: the grade average times ten.' },
  ptsBridge: { no: (a, p) => `${a} i snitt tilsvarer ${p} karakterpoeng.`,
               en: (a, p) => `An average of ${a} corresponds to ${p} grade points.` },
  // the forecast under each chance: what the percentage is measured against
  fcLine: { no: (y, m, s) => `Forventet poenggrense ${schoolYear(y)}: ca. ${m} ± ${s}`,
            en: (y, m, s) => `Expected threshold ${schoolYear(y)}: about ${m} ± ${s}` },
  fcOpen: { no: f => `${f} % sjanse for ingen venteliste`, en: f => `${f}% chance of no waiting list` },
  // an area that never had a waiting list (openChance): no figure to expect, and a word for it
  fcNoQueue: { no: 'Trolig ingen venteliste', en: 'Probably no waiting list' },
  // the same forecast as a table column on the pages of text (layouts/County.astro)
  fcCol: { no: y => `Forventet ${schoolYear(y)}`, en: y => `Expected ${schoolYear(y)}` },
  // what the expected poenggrense is and how sure, said once wherever it is
  // shown to a reader who has not typed an average (ADR 0001). held: the
  // county outside the model whose own figures alone it is built on
  fcNote: {
    no: (y, r, held) => `Forventet poenggrense er en prognose for skoleåret ${schoolYear(y)}${r ? ` (${r}. inntak)` : ''}, regnet ut fra ${held ? `tallene fra ${held} alene` : 'historikken til skolen og programområdet'}. Den gjelder hvis det blir venteliste. Tallet etter ± viser hvor mye prognosen typisk bommer. Prognosen vet ikke om fylket har vedtatt flere eller færre plasser.`,
    en: (y, r, held) => `The expected threshold is a forecast for the ${schoolYear(y)} school year${r ? ` (${ordEn(r)} intake)` : ''}, worked out from ${held ? `${held}'s own figures alone` : 'the history of the school and the programme area'}. It applies if there is a waiting list. The figure after ± is how far off the forecast typically is. It does not know whether the county has decided on more or fewer places.`,
  },
  bandLabel:  { no: b => ({ likely: '≥ 70 %', possible: '35–70 %', unlikely: '< 35 %' })[b],
                en: b => ({ likely: '≥ 70%', possible: '35–70%', unlikely: '< 35%' })[b] },
  legendZoomHint: { no: 'Zoom inn for å se sjansen per skole.', en: 'Zoom in to see each school’s chance.' },
  legendChance: { no: (x, ys) => `Estimert sjanse med ${x} i snitt, ${ys}`,
                  en: (x, ys) => `Estimated chance with an average of ${x}, ${ys}` },
  yearsOr: { no: ys => ys.length < 2 ? ys.join('') : `${ys.slice(0, -1).join(', ')} eller ${ys.at(-1)}`,
             en: ys => ys.length < 2 ? ys.join('') : `${ys.slice(0, -1).join(', ')} or ${ys.at(-1)}` },
  legendChanceSize: { no: 'Fargen gjelder det programområdet på skolen der sjansen er best. Størrelsen viser hvor stor andel av programområdene som er innen rekkevidde (≥ 35 %)',
                      en: 'The colour is for the programme area at the school with the best chance. Size shows what share of the programme areas are within reach (≥ 35%)' },
  moreLabel: { no: 'Vis mer', en: 'Show more' },
  lessLabel: { no: 'Vis mindre', en: 'Show less' },
  legendNoForecast: { no: 'Ingen prognose', en: 'No forecast' },
  tipChance:  { no: (x, L, R, U, n, y) => `Med ${x} i snitt i skoleåret ${schoolYear(y)}: <b>${L}</b> sannsynlig, ${R} mulig, ${U} lite sannsynlig (${n} programområde${n === 1 ? '' : 'r'})`,
                en: (x, L, R, U, n, y) => `With an average of ${x} in the ${schoolYear(y)} school year: <b>${L}</b> likely, ${R} possible, ${U} unlikely (${n} programme area${n === 1 ? '' : 's'})` },
  tipBest:    { no: (p, prog) => `Best sjanse: ${p} % (${prog})`, en: (p, prog) => `Best chance: ${p}% (${prog})` },
  tipNoForecast: { no: 'Ingen prognose for denne skolen', en: 'No forecast for this school' },
  // a county outside the model (HELD_OUT): the tooltip and the chance block say why
  // the satellite fit forecasts every live programme area in a held-out county,
  // so this is the rare case: a school or programme area it could not reach
  heldOutForecast: { no: f => `Ingen prognose her. Tallene fra ${f} kan ikke sammenlignes med andre fylker`,
                     en: f => `No forecast here. The figures from ${f} cannot be compared with other counties` },
  // the same field on a phone's school sheet, before it has a figure
  ptsAsk:     { no: 'Skriv inn karaktersnittet ditt for å se sjansen din', en: 'Enter your grade average to see your chance' },
  chanceNoneInScope: { no: 'Ingen prognose for programområdene i dette utvalget.',
                       en: 'No forecast for the programme areas in this selection.' },
  // The head counts over the programme areas that HAVE a forecast (n, which is
  // also the number of chips the list renders below) and then names that scope
  // outright, with the rest of the panel's rows in the parenthetical. Printing
  // n as a bare denominator was the bug: it read as the whole school, and the
  // hero right above it said something larger. The tail is dropped when every
  // programme area in scope has a forecast.
  chanceScope: { no: (m, tot) => (m ? `. ${m} av ${tot} har ingen prognose` : ''),
                 en: (m, tot) => (m ? `. ${m} of ${tot} ${m === 1 ? 'has' : 'have'} no forecast` : '') },
  // «Estimert sjanse» leads every head, as the legend does: Vestfold's intake
  // office asked that the chance read as an estimate (30 Sept 2026)
  chanceHeadL: { no: (x, L, n, m, tot) => `Estimert sjanse med ${x} i snitt: sannsynlig plass på ${L} av ${n} programområde${n === 1 ? '' : 'r'}${T.chanceScope.no(m, tot)}`,
                 en: (x, L, n, m, tot) => `Estimated chance with an average of ${x}: a place is likely at ${L} of ${n} programme area${n === 1 ? '' : 's'}${T.chanceScope.en(m, tot)}` },
  chanceHeadR: { no: (x, R, n, m, tot) => `Estimert sjanse med ${x} i snitt: mulig plass på ${R} av ${n} programområde${n === 1 ? '' : 'r'}${T.chanceScope.no(m, tot)}`,
                 en: (x, R, n, m, tot) => `Estimated chance with an average of ${x}: a place is possible at ${R} of ${n} programme area${n === 1 ? '' : 's'}${T.chanceScope.en(m, tot)}` },
  // One area keeps its digit on purpose: figure-invariants I10 reads ch.n out of
  // this string, and "det ene programområdet" would leave the count nowhere in
  // the head for it (and for a reader) to check. «alle 1 programområdene» was
  // read as a fault by three of eight testers (22 Dec 2026); «1 av 1» is the
  // form the two heads above use.
  chanceHeadU: { no: (x, n, m, tot) => `Estimert sjanse med ${x} i snitt: lite sannsynlig plass på ${n === 1 ? '1 av 1 programområde' : `alle ${n} programområdene`}${T.chanceScope.no(m, tot)}`,
                 en: (x, n, m, tot) => `Estimated chance with an average of ${x}: a place is unlikely at ${n === 1 ? 'the 1 programme area' : `all ${n} programme areas`}${T.chanceScope.en(m, tot)}` },
  chanceCounts: { no: (L, R, U) => `${L} sannsynlig (≥ 70 %), ${R} mulig (35–70 %), ${U} lite sannsynlig (< 35 %)`,
                  en: (L, R, U) => `${L} likely (≥ 70%), ${R} possible (35–70%), ${U} unlikely (< 35%)` },
  // the areas in the count above that no forecast stands behind (openChance)
  chanceOpenN: { no: (o, n) => (o === n ? (n === 1 ? 'Programområdet har' : 'Programområdene har') : `${o} av ${n} programområder har`) + ' aldri hatt venteliste og regnes som nesten sikkert.',
                 en: (o, n) => (o === n ? (n === 1 ? 'The programme area has' : 'The programme areas have') : `${o} of ${n} programme areas ${o === 1 ? 'has' : 'have'}`) + ' never had a waiting list and count as near-certain.' },
  chanceSub: {
    no: (y, r, lo, hi) => `Prognose for skoleåret ${schoolYear(y)}${r ? ` (${r}. inntak)` : ''}, regnet ut fra skolens og programområdets historikk. Prognosen bommer typisk med ±${lo} til ±${hi} poeng, mest der historikken er kort. Prognosen vet ikke om fylket har vedtatt flere eller færre plasser for neste skoleår.`,
    en: (y, r, lo, hi) => `Forecast for the ${schoolYear(y)} school year${r ? ` (${ordEn(r)} intake)` : ''}, from the history of this school and programme. The forecast is typically off by ±${lo} to ±${hi} points, most where the history is short. It does not know whether the county has decided on more or fewer places for the next school year.`,
  },
  // ----- where the reader lives (home.ts, homeui.ts) -----
  homeAsk:    { no: 'Hvor bor du?', en: 'Where do you live?' },
  homeSet:    { no: k => `Du bor i ${k}`, en: k => `You live in ${k}` },
  homeNone:   { no: 'Ikke oppgitt', en: 'Not given' },
  homeOther:  { no: 'Andre fylker', en: 'Other counties' },
  homeFirst:  { no: a => `Sjansen gjelder søkere fra inntaksområdet ${a}.`,
                en: a => `The chance is for applicants from the ${a} intake area.` },
  homeIn:     { no: a => `Du hører til skolens inntaksområde, ${a}.`,
                en: a => `You belong to the school’s intake area, ${a}.` },
  homeOutArea: { no: a => `Søkere fra inntaksområdet ${a} går foran deg. Sjansen din er derfor sjansen for at det ikke blir venteliste.`,
                 en: a => `Applicants from the ${a} intake area go before you. Your chance is therefore the chance that no waiting list forms.` },
  homeOutCounty: { no: f => `Søkere som bor i ${f}, går foran deg. Sjansen din er derfor sjansen for at det ikke blir venteliste.`,
                   en: f => `Applicants living in ${f} go before you. Your chance is therefore the chance that no waiting list forms.` },
  homePart:   { no: (n, m) => `På ${n} av ${m} programområder går søkere fra skolens inntaksområde foran. Resten tar inn fra hele fylket.`,
                en: (n, m) => `At ${n} of ${m} programme areas, applicants from the school’s intake area go first. The rest admit from the whole county.` },
  homePostcodes: { no: c => `Unntak: postnummer ${c} hører til skolens område.`,
                   en: c => `Exception: postcodes ${String(c).replace(/ og /g, ' and ')} belong to the school’s area.` },
  homeBlind:  { no: f => `Søkere som bor i ${f}, går foran deg. Tallene derfra viser ikke hvor det ble venteliste, så sjansen din kan ikke regnes ut.`,
                en: f => `Applicants living in ${f} go before you. Its figures do not show where a waiting list formed, so your chance cannot be worked out.` },
  homeInnlandet: { no: 'I Innlandet må førsteønsket være den nærmeste skolen som har tilbudet. Utover det avgjør poengene.',
                   en: 'In Innlandet your first wish must be the nearest school with the programme. Beyond that, points decide.' },
  homeTelemark: { no: 'I Telemark går søkere foran på sin egen nærskole. Det er ikke regnet med i sjansen.',
                  en: 'In Telemark applicants go first at their own nearest school. The chance does not take that into account.' },
  homeTip:    { no: (w, p) => `Søkere fra ${w} går foran deg. ${p} % er sjansen for at det ikke blir venteliste.`,
                en: (w, p) => `Applicants from ${w} go before you. ${p}% is the chance that no waiting list forms.` },
  homeCopy:   { no: 'andre søkere går foran', en: 'other applicants go first' },
  chanceCal:  { no: c => `Testet mot inntakene i 2025 og 2026 traff 80 %-intervallet ${c} % av gangene.`,
                en: c => `Tested against the 2025 and 2026 intakes, the 80% interval was right ${c}% of the time.` },
  // a held-out county (HELD_OUT) is forecast from its own figures, so it
  // carries its own spread and its own measured coverage (meta.held_out_*):
  // the panel's numbers are measured on cells of a different kind
  chanceSubHeld: {
    no: (y, r, s, f) => `Prognose for skoleåret ${schoolYear(y)}${r ? ` (${r}. inntak)` : ''}, regnet ut fra tallene fra ${f} alene. Prognosen bommer typisk med ±${s} poeng. Prognosen vet ikke om fylket har vedtatt flere eller færre plasser for neste skoleår.`,
    en: (y, r, s, f) => `Forecast for the ${schoolYear(y)} school year${r ? ` (${ordEn(r)} intake)` : ''}, from ${f}'s own figures alone. The forecast is typically off by ±${s} points. It does not know whether the county has decided on more or fewer places for the next school year.`,
  },
  chanceTested: { no: (f, c, ys) => `Testet mot inntakene i ${ys} i ${f} traff 80 %-intervallet ${c} % av gangene.`,
                  en: (f, c, ys) => `Tested against the ${ys} intakes in ${f}, the 80% interval was right ${c}% of the time.` },
  // the fallback where the county's own years are too few to measure
  chanceUntested: { no: f => `Prognosen bygger bare på tallene fra ${f} og er ikke testet mot tidligere inntak, slik prognosene i de andre fylkene er.`,
                    en: f => `The forecast is built on ${f}'s own figures alone and is not tested against earlier intakes the way the other counties' forecasts are.` },
  chTitle: {
    // pf may be null: a county whose source has no fill state has its π pinned
    // at 1 and no fill figure to show (Telemark today; HELD_OUT in helpers.ts,
    // passed as null by templates.ts)
    no: (p, y, m, sd, pf, h) => `Estimert sjanse for plass i skoleåret ${schoolYear(y)} med snittet ditt: ${p} %. Forventet grense ca. ${m} ± ${sd}${pf == null ? '' : `; sannsynlighet for at det blir venteliste: ${pf} %`}. Bygger på ${h} år med tall for dette programområdet.`,
    en: (p, y, m, sd, pf, h) => `Estimated chance of a place in the ${schoolYear(y)} school year with your average: ${p}%. Expected threshold about ${m} ± ${sd}${pf == null ? '' : `; probability of a waiting list at all: ${pf}%`}. Built on ${h} ${h === 1 ? 'year' : 'years'} of figures for this programme area.`,
  },
  // ----- my choices -----
  pickAdd:    { no: 'Legg til i ønskene mine', en: 'Add to my wishes' },
  pickRemove: { no: 'Fjern fra ønskene mine', en: 'Remove from my wishes' },
  choicesHead: { no: n => `Ønskene mine (${n})`, en: n => `My wishes (${n})` },
  // the folded list's one line on a phone: the head, then the chance in short
  choicesBrief: { no: (how, p) => `minst én plass ${how} ${p} %`, en: (how, p) => `at least one place ${how} ${p}%` },
  choicesBriefHow: { no: { about: 'ca.', upTo: 'inntil', over: 'over' }, en: { about: 'about', upTo: 'up to', over: 'over' } },
  choicesShow: { no: 'Vis', en: 'Show' },
  choicesHide: { no: 'Skjul', en: 'Hide' },
  choicesFoldLabel: { no: open => open ? 'Skjul ønskene' : 'Vis ønskene', en: open => open ? 'Hide the wishes' : 'Show the wishes' },
  choicesClear: { no: 'Tøm', en: 'Clear' },
  choicesClearSure: { no: 'Sikker?', en: 'Sure?' },
  // said to a screen reader when a wish is added or taken out (tips.ts say)
  choicesAdded: { no: (what, n) => `Lagt til: ${what}. Du har ${n} ${n === 1 ? 'ønske' : 'ønsker'}.`, en: (what, n) => `Added: ${what}. You have ${n} ${n === 1 ? 'wish' : 'wishes'}.` },
  choicesTaken: { no: (what, n) => `Fjernet: ${what}. Du har ${n} ${n === 1 ? 'ønske' : 'ønsker'}.`, en: (what, n) => `Removed: ${what}. You have ${n} ${n === 1 ? 'wish' : 'wishes'}.` },
  choicesCleared: { no: 'Ønskene er tømt', en: 'Your wishes are cleared' },
  choicesOpen: { no: 'Åpne skolen', en: 'Open the school' },
  choicesOpenOne: { no: (sch, what) => `Åpne ${sch} – ${what}`, en: (sch, what) => `Open ${sch} – ${what}` },
  choicesRemoveOne: { no: (sch, what) => `Fjern ${what} ved ${sch} fra ønskene mine`,
                      en: (sch, what) => `Remove ${what} at ${sch} from my wishes` },
  choicesSum: { no: (L, R, U) => `${L} sannsynlig, ${R} mulig, ${U} lite sannsynlig`,
                en: (L, R, U) => `${L} likely, ${R} possible, ${U} unlikely` },
  choicesAny: { no: p => `Sjansen for minst én plass: ca. ${p} %`, en: p => `Chance of at least one place: about ${p}%` },
  // several wishes: the product of independent chances is a ceiling, not an
  // estimate (meta.halflife_search.wish_list_check), so it says «inntil»
  choicesAnyUpTo: { no: p => `Sjansen for minst én plass: inntil ${p} %`, en: p => `Chance of at least one place: up to ${p}%` },
  choicesAnyTitle: {
    no: 'Regnet som om ønskene var uavhengige av hverandre. Det er de ikke helt: Et år med hard konkurranse rammer flere av dem samtidig, og to programområder ved samme skole henger sammen. Målt mot tidligere år er tallet 3–6 prosentpoeng for høyt for en vanlig liste, og 10–20 når det er under 50 %. Derfor står det «inntil», og tallet vises aldri over 95 %.',
    en: 'Computed as if the wishes were independent of each other. They are not quite: a hard year hits several of them at once, and two programme areas at one school go together. Measured against earlier years, the figure is 3–6 percentage points too high for a typical list, and 10–20 when it is under 50%. Hence “up to”, and it is never shown above 95%.',
  },
  choicesNudge: { no: 'Ingen av ønskene er sannsynlige. Vurder å ta med et sikrere ønske.',
                  en: 'None of the wishes is likely. Consider adding a safer one.' },
  choicesNoPts: { no: 'Skriv inn karaktersnittet ditt for å se sjansen per ønske.',
                  en: 'Enter your grade average to see the chance per wish.' },
  choicesNoPred: { no: 'Ingen prognose', en: 'No forecast' },
  choicesPartial: { no: (n, m) => `Regnet ut fra ${n} av ${m} ønsker – resten har ingen prognose.`,
                    en: (n, m) => `Worked out from ${n} of ${m} wishes – the rest have no forecast.` },
  // ----- the final round, where the county publishes an earlier one -----
  finalRoundChip: { no: (r, p) => `Ved ${r}. inntak (siste): ca. ${p} %`, en: (r, p) => `By the ${ordEn(r)} intake (final): about ${p}%` },
  // `same` is true when the final round's likely count equals the published
  // round's: the probability is still higher (never lower, measured 8 Sept
  // 2026 on 4 266 pairs), but the reader sees the same count, so the sentence
  // says so instead of promising a rise the figure beside it does not show
  finalRoundNote: {
    no: (r, L, n, same) => `Fylket publiserer 1. inntak. Ved ${r}. inntak – det siste – er sjansen ` +
      (!same ? `høyere: sannsynlig plass på ${L} av ${n}.`
       : L ? `noe høyere: fortsatt sannsynlig plass på ${L} av ${n}.`
       : `noe høyere, men fortsatt ikke sannsynlig plass: 0 av ${n}.`) +
      ` Målt på fylkets egne tall for begge inntakene.`,
    en: (r, L, n, same) => `The county publishes the 1st intake. By the ${ordEn(r)} intake – the final one – the chance is ` +
      (!same ? `higher: a place is likely at ${L} of ${n}.`
       : L ? `somewhat higher: a place is still likely at ${L} of ${n}.`
       : `somewhat higher, but a place is still not likely: 0 of ${n}.`) +
      ` Measured on the county's own figures for both intakes.`,
  },
  chanceRoundUnknown: { no: 'Fylket oppgir ikke hvilket inntak tallene er fra. Sjansen gjelder det inntaket fylket publiserer.',
                        en: 'The county does not state which intake its figures are from. The chance refers to the intake the county publishes.' },
  // Møre og Romsdal's dashboard masks any figure of 25 or less with * and
  // legends it «alle kom inn, eller laveste karakter var under 25»; the
  // dataset follows that rule (tools/extractors/mro.py), so its "ingen
  // venteliste" is the county's own reading, not an observed queue state
  openRuleNote: { no: 'Møre og Romsdal viser «ingen venteliste» der alle kom inn eller poenggrensen var 25 poeng eller lavere – fylkets egen regel. Hvilken av de to, sier ikke fylket.',
                  en: 'Møre og Romsdal shows “no waiting list” where everyone got in or the threshold was 25 points or less – the county\'s own rule. Which of the two, the county does not say.' },
  // a figure below 10,0 (belowFullRecord in helpers.ts): Oslo's
  // Inntakskontoret explained the rule on 5 Oct 2026
  partialRecordNote: { no: 'En poenggrense under 10,0 betyr at den siste som kom inn, manglet tallkarakter i noen fag. Alle søkere med tallkarakter i alle fag fikk plass.',
                       en: 'A threshold below 10.0 means the last applicant admitted had no numeric grade in some subjects. Every applicant with a numeric grade in every subject got a place.' },
  // Telemark's extract gives the lowest points among the admitted for every
  // offered programme and no fill state, so the county is published but held
  // out of the model (tools/extractors/telemark.py, HELD_OUT in tools/model.py)
  // a county whose figures stop years ago (HISTORY_ONLY in helpers.ts)
  historyOnlyNote: { no: f => `${f} publiserer ikke poenggrenser i dag. Tallene her er de siste som er funnet, og Poengkart lager ingen prognose for skolene i fylket.`,
                     en: f => `${f} does not publish thresholds today. The figures here are the latest found, and Poengkart makes no forecast for the county's schools.` },
  heldOutNote: { no: f => `${f} oppgir laveste poengsum blant de inntatte for hvert programområde, men ikke om alle søkerne fikk plass. Tallene kan derfor ikke sammenlignes med poenggrensene i andre fylker, og prognosen her bygger bare på fylkets egne tall.`,
                 en: f => `${f} gives the lowest points among those admitted to each programme area, but not whether every applicant got a place. The figures therefore cannot be compared with thresholds in other counties, and the forecast here is built on the county's own figures alone.` },
  // the county sent its figures asking that they be read as a guide only
  // (GUIDE_ONLY in helpers.ts; Vestfold's intake office, 28 Oct 2026)
  guideOnlyNote: { no: f => `${f} fylkeskommune ber om at tallene brukes som veiledende. Laveste inntatte poeng kan endre seg mye fra år til år, blant annet fordi antall skoleplasser og søkemønsteret endrer seg.`,
                   en: f => `${f} county asks that the figures be read as a guide only. The lowest points admitted can change a lot from year to year, among other things because the number of places and the pattern of applications change.` },
  finalRoundUnknown: {
    no: 'Fylket publiserer bare 1. inntak. Flere kommer inn i senere inntak, men det finnes ikke tall for hvor mange.',
    en: 'The county publishes the 1st intake only. More get in at later intakes, but there are no figures for how many.',
  },
  adjLine:    { no: (d, se) => `${d} poeng i forhold til samme programområder ellers i fylket (± ${se})`,
                en: (d, se) => `${d} points relative to the same programme areas elsewhere in the county (± ${se})` },
  adjTitle: {
    no: 'Hvor mye høyere eller lavere skolens poenggrenser ligger enn de samme programområdene ellers i fylket, når sammensetningen av programområder er tatt hensyn til. Et mål på etterspørsel, ikke på kvalitet.',
    en: 'How much higher or lower this school\'s thresholds run than the same programme areas elsewhere in the county, once its mix of programme areas is accounted for. A measure of demand, not of quality.',
  },
  // ----- places: «Nær …» (places.ts, listview.ts setNear) -----
  nearBtn:     { no: 'Nær et sted', en: 'Near a place' },
  nearChip:    { no: p => `Nær ${p}`, en: p => `Near ${p}` },
  nearClear:   { no: 'Slutt å sortere etter avstand', en: 'Stop sorting by distance' },
  nearLabel:   { no: 'Sorter skolene etter avstand fra et sted', en: 'Sort the schools by distance from a place' },
  nearPh:      { no: 'Kommune eller tettsted…', en: 'Municipality or town…' },
  nearMe:      { no: 'Der jeg er nå (bruk posisjonen min)', en: 'Where I am now (use my location)' },
  nearMeName:  { no: 'deg', en: 'you' },
  nearPlace:   { no: p => `Nær ${p} – sorter etter avstand`, en: p => `Near ${p} – sort by distance` },
  nearSchools: { no: n => `${n} ${n === 1 ? 'skole' : 'skoler'}`, en: n => `${n} ${n === 1 ? 'school' : 'schools'}` },
  nearNone:    { no: 'Ingen skole ligger i et sted med det navnet. Prøv kommunen, eller bruk posisjonen din.',
                 en: 'No school stands in a place by that name. Try the municipality, or use your location.' },
  nearSet:     { no: p => `Skolene er sortert etter avstand fra ${p}.`, en: p => `The schools are sorted by distance from ${p}.` },
  nearCleared: { no: 'Skolene er ikke lenger sortert etter avstand.', en: 'The schools are no longer sorted by distance.' },
  nearFoot:    { no: 'Avstand i luftlinje, ikke reisevei. Stedet du valgte, lagres bare i denne nettleseren.',
                 en: 'Distance as the crow flies, not travel time. The place you picked is kept in this browser only.' },
  // ----- the List view's two row kinds -----
  listModeLabel:   { no: 'Vis én rad per', en: 'Show one row per' },
  listModeSchools: { no: 'Skole', en: 'School' },
  listModeAreas:   { no: 'Programområde', en: 'Programme area' },
  // vg1: the rows are all Vg1, so the level is said here and not on each
  listCountAreas:  { no: (n, vg1) => `${n} ${n === 1 ? 'programområde' : 'programområder'}${vg1 ? ' på Vg1' : ''}, siste publiserte år`,
                     en: (n, vg1) => `${n} programme area${n === 1 ? '' : 's'}${vg1 ? ' at Vg1' : ''}, latest published year` },
  listAreasNoPts:  { no: 'Skriv inn karaktersnittet ditt for å se sjansen for plass på hver rad.',
                     en: 'Enter your grade average to see the chance of a place on every row.' },
  listColDist:  { no: 'Avstand', en: 'Distance' },
  listColDistTip: { no: p => `Avstand i luftlinje fra ${p}`, en: p => `Straight-line distance from ${p}` },
  listColCut:   { no: 'Grense', en: 'Threshold' },
  listCutInline: { no: (v, y) => `grense ${v} i ${y}`, en: (v, y) => `threshold ${v} in ${y}` },
  listColCutTip: { no: 'Poenggrensen siste publiserte år', en: 'The threshold in the latest published year' },
  listColFc:    { no: 'Forventet', en: 'Expected' },
  listColFcTip: { no: ys => `Forventet poenggrense i skoleåret ${ys}, hvis det blir venteliste. Sjansen tar også med muligheten for at det ikke blir venteliste.`,
                  en: ys => `Expected threshold in the ${ys} school year, if there is a waiting list. The chance also allows for there being none.` },
  // Buskerud's guide rows carry an asterisk in the list, as in the county's table
  listGuide:    { no: '* Poenggrensen er kun veiledende: Elevene tas inn på intervju eller ferdighet i tillegg til karakterer. Derfor vises ingen sjanse.',
                  en: '* The threshold is only a guide: pupils are admitted on interview or skill as well as grades. So no chance is shown.' },
  listVg1Only:  { no: fs => `Bare Vg1 er publisert i ${fs}. Skolene der kan ha Vg2 og Vg3 som ikke vises her.`,
                  en: fs => `Only Vg1 is published in ${fs}. Schools there may offer Vg2 and Vg3 that are not shown here.` },
  listColPick:  { no: 'Ønske', en: 'Wish' },
  openNearTitle: { no: 'Programområdet har aldri hatt venteliste: alle som søkte, har fått plass. Regnet som nesten sikkert.',
                   en: 'This programme area has never had a waiting list: everyone who applied got a place. Counted as near-certain.' },
  // ----- the wish list: order, copy, the capped total -----
  choicesAnyOver: { no: p => `Sjansen for minst én plass: over ${p} %`, en: p => `Chance of at least one place: over ${p}%` },
  choicesUpOne:   { no: (sch, what, r) => `Flytt ønske ${r}, ${what} ved ${sch}, opp`,
                    en: (sch, what, r) => `Move wish ${r}, ${what} at ${sch}, up` },
  choicesDownOne: { no: (sch, what, r) => `Flytt ønske ${r}, ${what} ved ${sch}, ned`,
                    en: (sch, what, r) => `Move wish ${r}, ${what} at ${sch}, down` },
  choicesCopy:    { no: 'Kopier liste', en: 'Copy list' },
  choicesCopied:  { no: 'Lista er kopiert. Lim den inn der du vil.', en: 'The list is copied. Paste it wherever you like.' },
  choicesCopyFail: { no: 'Nettleseren ga ikke tilgang til utklippstavlen. Marker lista og kopier den selv.',
                     en: 'The browser did not let us reach the clipboard. Select the list and copy it yourself.' },
  copyHead:    { no: 'Ønskene mine', en: 'My wishes' },
  copyHeadPts: { no: x => `Ønskene mine, med ${x} i snitt`, en: x => `My wishes, with an average of ${x}` },
  copyFoot:    { no: (h, d) => `Fra ${h}, ${d}. Sjansene er estimater ut fra tidligere år, ikke en garanti.`,
                 en: (h, d) => `From ${h}, ${d}. The chances are estimates from earlier years, not a guarantee.` },
  band_likely:   { no: 'sannsynlig', en: 'likely' },
  band_possible: { no: 'mulig', en: 'possible' },
  band_unlikely: { no: 'lite sannsynlig', en: 'unlikely' },
};
export const t = (k, ...a) => {
  // an unknown lang (stale or tampered pk-lang) falls back to Norwegian
  // instead of stamping "undefined" across the page and throwing in bindTips
  const e = T[k], v = e[S.lang] !== undefined ? e[S.lang] : e.no;
  return typeof v === 'function' ? v(...a) : v;
};

export function initI18n() {
}
