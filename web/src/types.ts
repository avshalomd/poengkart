/* The data contract, and the ambient declarations for the globals the app
   touches but does not own.

   Everything below is written from the two generated files themselves —
   web/public/data/schools.json and web/public/data/model.json, read with the
   script in the task brief — and not from memory. The rule that decided every
   `?`: a key that is present on every record is required, a key missing from
   even one record is optional. The counts behind each decision are in
   .superpowers/sdd/2026-09-16-rebuild-stage-1-2/task-7-report.md. */

/** One (school, programområde, year) cell. The tokens are the counties' own
    states (CONTEXT.md, "Cell states"): a number is the poenggrense. Only these
    four strings occur in the data — 'open', 'F', 'D' and 'U'. */
export type CellValue = number | 'open' | 'F' | 'D' | 'U';
/** The five values `level` actually takes. 'Vg2/Vg3' is a joined series a
    county publishes as one row; 'Vg4' is the fourth year of a few programmes. */
export type Level = 'Vg1' | 'Vg2' | 'Vg3' | 'Vg4' | 'Vg2/Vg3';

export interface Program {
  program: string;
  program_en: string;
  level: Level;
  /** Udir's two-letter utdanningsprogram code; the keys of CATS in i18n.ts. */
  category: string;
  /** year (as a four-digit string) → the county's published cell */
  values: Record<string, CellValue>;
  grep?: string;
  /** the county's earlier intake, where it publishes more than one round */
  values_r1?: Record<string, CellValue>;
  values_r3?: Record<string, CellValue>;
  means?: Record<string, number>;
  /** years the county footnotes the cell as only a guide, with the number of
      asterisks it prints (Buskerud: 1 YSK by interview, 2 musikk, dans og
      drama and 3 toppidrett by skill) */
  guide?: Record<string, number>;
  /** former labels for the same series, so a stored wish can be re-keyed */
  aliases?: string[];
  /** the register's older name for this series' code, where some of its
      figures were published under it (Helse- og sosialfag to 2012) */
  former_names?: string[];
  official?: string;
}

/** One programme a private school runs this year, from Udir's pupil counts. */
export interface PrivProgramme {
  code: string;
  /** Udir's two-letter utdanningsprogram code; the keys of CATS in i18n.ts */
  category: string;
  name: string;
  level: Level;
  pupils: number;
}
/** A published applicant count: one per school year and scope. */
export interface PrivFigure {
  /** the school year the intake was for, «2026/27» */
  year: string;
  scope: 'vg1' | 'programme';
  programme?: string;
  /** the utdanningsprogram's code, where the programme is one the app can name */
  category?: string;
  applicants: number;
  places?: number;
  source: string;
  source_name: string;
}
/** The school fee (skolepenger) the school itself states: lowest to highest
    across its programmes for one school year, or that it charges none. */
export interface PrivFee {
  none?: true;
  min?: number;
  max?: number;
  per?: 'year' | 'month' | 'semester';
  /** how many months of the year are paid, where the school says so */
  months?: number;
  /** the school year the price is for, «2027/28»; absent where the school names none */
  year?: string;
  /** the price has a second part that varies with the sport */
  extra?: boolean;
  /** the school's own page or document the price stands in */
  source: string;
}
/** What boarding (internat) costs at a boarding school, as the school states
    it: lowest to highest across its rooms. */
export interface PrivBoard {
  min: number;
  max: number;
  per: 'year' | 'month';
  year?: string;
  /** the one figure is a base price with supplements on top: «fra» */
  from?: true;
  /** meals are priced apart from the room, at this much in the same unit */
  meals?: number;
  source: string;
}
/** What a private school's sheet shows in place of thresholds
    (tools/private_schools.py writes it; every key but pupil_year is optional). */
export interface Priv {
  ranking?: 'grades' | 'grades+sport' | 'grades+audition' | 'need' | 'assessment' | 'priority';
  channel?: 'school' | 'vigo' | 'both';
  /** the main application deadline, «MM-DD» */
  deadline?: string;
  /** after that deadline the school takes applicants as they come */
  rolling?: boolean;
  rules_url?: string;
  pupil_year: string;
  programmes?: PrivProgramme[];
  figures?: PrivFigure[];
  fee?: PrivFee;
  board?: PrivBoard;
}

export interface School {
  name: string;
  fylke: string;
  fylkesnummer: string;
  /** the intake round the figures are from; null where the county is silent */
  round: string | null;
  programs: Program[];
  nsr_name: string;
  lat: number;
  lon: number;
  catchment?: boolean;
  orgnr?: string;
  url?: string;
  address?: string;
  inntaksregion?: string;
  /** the kommune the school stands in, and the post town of its address
      (tools/places.py); every school has both in the current build */
  kommune?: string;
  sted?: string;
  photo?: string;
  photo_source?: string;
  photo_page?: string;
  photo_credit?: string;
  photo_license?: string;
  photo_position?: string;
  photo_note?: string;
  wiki_url?: string;
  wiki_extract?: string;
  merged_from?: string[];
  merged_year?: number;
  /** county → the years it published this school's figures, where that is
      not the school's county today (Røyken: Buskerud 2012–2014) */
  former_county?: Record<string, string[]>;
  uncertain_years?: number[];
  /** Only on a private school (web/public/data/private.json): it runs its own
      intake, has no thresholds (`programs` is empty) and is in S.PRIV, never
      in the dataset the figures, the model and the counts are read from. */
  priv?: Priv;
  /** Not in the JSON: progKeyMap() caches each programme's wish key on the
      school object it built it from (chance.ts). */
  _pk?: Map<Program, string>;
  /** Not in the JSON: the full record has been added (core.ts mergeSchool) */
  _full?: boolean;
}

export interface County {
  code: string;
  fylke: string;
  round: string | null;
  rights: string;
  free_choice: boolean;
  source: string;
  /** how many of this county's schools the dataset carries */
  schools: number;
  levels?: string;
  also_publishes?: string;
  round_note?: string;
  source_file?: string;
  note?: string;
  /** year → round, for the years whose figures come from another round than
      the county's usual one; null where that year's figures state no round
      (tools/build_dataset.py writes it only when the county has such a year). */
  round_years?: Record<string, string | null>;
  /** the years whose every published figure comes from a copy of the
      county's table (a newspaper, a document archive), not its own file */
  reprint_years?: string[];
  /** the years whose figures were worked out from what the county printed
      (Agder 2020-21: a hundreds offset subtracted), not read as printed */
  decoded_years?: string[];
  /** the years whose figures are the lowest points among the admitted, with
      no marker for «everyone got in» (Nordland 2019-21) */
  lowest_admitted_years?: string[];
  /** the years printed with the county supplement added and published with it
      subtracted (Nordland 2013-15: «Fylkestillegget er 800 poeng») */
  supplement_years?: string[];
}

export interface Dataset {
  counties: County[];
  schools: School[];
  years: number[];
  /** the day (Oslo, YYYY-MM-DD) the published figures last changed, and the
      hash of those figures that dates it (tools/build_dataset.py stamp()) */
  updated?: { date: string; figures: string };
}

/* ---- model.json (tools/model.py) ---- */

/** One programme's forecast for the county's next publication year:
    m = expected threshold, s = its backtest error, pi = P(a queue forms),
    h = how many published years it was fitted on. */
/** j: the step between the series' two newest figures, present only when it
    is larger than meta.jump_points (tools/model.py); its spread s already
    carries meta.sigma_jump_multiplier */
export interface Forecast { m: number; s: number; pi: number; h: number; j?: number }

/** What the county's final round did to its published round, measured on the
    county's own pairs (meta.round_bridge). */
export interface RoundBridge {
  fylke: string;
  from_round: string;
  to_round: string;
  n_pairs: number;
  mean: number;
  sd: number;
  n_had_queue: number;
  n_vanished: number;
  share_vanished: number;
  by_category?: Record<string, { n: number; mean: number; n_had_queue: number; share_vanished: number }>;
}

/** The keys of the meta block the app may read. The block carries thirty; one
    that is not named here does not exist for the app, and one that is named here
    must travel in the first data file (META_KEYS in core.ts, which the type check
    holds to this list): target_year once did not, and the chances that need it
    were right in every test and gone on the site. */
export interface ModelMeta {
  error_quantiles?: number[];
  round_bridge?: Record<string, RoundBridge>;
  sigma_forecast?: Record<string, number>;
  sigma_level_multiplier?: Record<string, number>;
  sigma_group_multiplier?: Record<string, number>;
  sigma_jump_multiplier?: Record<string, number>;
  jump_points?: number;
  backtest_eval_years?: {
    coverage80?: number;
    /** the same scores for Vg1 and for Vg2 and up (tools/model.py, LEVEL_GROUPS) */
    by_level?: { level: string; n: number; coverage80: number; rmse: number; [k: string]: unknown }[];
    [k: string]: unknown;
  };
  /** county → the intake its forecasts are for (tools/forecast_year.py) */
  target_year?: Record<string, number>;
  /** held-out county → the spread and the record measured on its own figures */
  held_out_sigma?: Record<string, number>;
  held_out_backtest?: Record<string, { years: number[]; coverage80: number; [k: string]: unknown }>;
}

/** Keyed "Fylke|Skolenavn". alpha and programs are absent for the schools the
    fit had too little to say about (9 and 8 of 228 in the build of 17 September 2026). */
export interface ModelSchool {
  year: number;
  round: string | null;
  alpha?: number;
  alpha_se?: number;
  alpha_n?: number;
  alpha_rank?: number;
  /** a county the model holds out (meta.held_out): these forecasts come from
      the county's own figures alone, off the finished fit, and are never
      scored (Satellite in tools/model.py) */
  held_out?: boolean;
  /** programme key (chance.ts progKeyMap) → its forecast */
  programs?: Record<string, Forecast>;
}

export interface Model {
  meta: ModelMeta;
  schools: Record<string, ModelSchool>;
}

/* ---- the app's own shapes ---- */

export type Lang = 'no' | 'en';
export type Band = 'likely' | 'possible' | 'unlikely';
/** `adv` is the rådgiver view, for those who are invited (radgiver.ts). */
export type View = 'map' | 'list' | 'adv';

/** theme, text size and the colour-blind palette (prefs.ts PREFS). */
export interface Prefs {
  theme: 'auto' | 'light' | 'dark';
  font: 'n' | 'lg' | 'xl';
  cvd: boolean;
}

/** One of the reader's wishes as it is stored: county, school and programme
    key, all strings, so a stored list survives a refresh (chance.ts okChoice). */
export interface Choice { f: string; s: string; k: string }

/** Which programme-area row the school panel's chart is showing. */
/** The school sheet's own state. `cat` is the utdanningsprogram the sheet's
    tabs and headings chose, or null while it follows the map's filter. */
export interface ChartState { prog: Program | null; cat: string | null }

/** The List view's sort: which column, and which way. */
export interface ListSort { key: string; dir: number }

/** A kommune or post town that has a school, at the middle of its schools
    (places.ts), or the reader's own position. */
export interface Place { name: string; kind: 'kommune' | 'sted' | 'me'; lat: number; lon: number;
                         n?: number; fylke?: string | null; f?: string }

/** A row in the search overlay: one of the school hits, the single county
    row above them, or a place to sort by distance from — renderOvList reads
    `county` and `place` first and the school's own fields otherwise. */
export interface SearchHit extends Partial<School> { county?: string; place?: Place }

/** The List view's two row kinds: a school each, or a programme area each. */
export type ListMode = 'schools' | 'areas';

/** Where closeSide() sends focus back to: a control by id, or the wish whose
    aria-label names it. */
export interface SideReturn { id?: string; who?: string | null }

/** The bug report's snapshot (feedback.ts bugContext); `rows` is the only
    field that is a list. */
export type BugContext = Record<string, string | string[]>;


declare global {
  interface Window {
    /* `va` is Vercel Analytics: the page loads it from /_vercel/insights, so it
       may or may not be there, and the two call sites already guard on that. */
    va?: (...a: any[]) => void;
    /** what was pressed and typed before the app had loaded (first.ts) */
    pkEarly?: { fields: Record<string, { type: string; value: string }>; click: { el: Element; x: number; y: number } | null; off(): void };
  }
  /* the maplibre-gl version the build vendored under /maplibre/<v>/ (astro.config.mjs `define`) */
  const __MAPLIBRE_VER__: string;
}
