import type { Page } from '@playwright/test';

/* The rådgiver's server for the browser tests: the preview server has no function
   behind /api/radgiver, so the answers are written here. */
export const ME = { in: true, email: 'kari@skole.no', name: 'Kari', role: 'radgiver', work: 'Skolen', joined: true, admin: false };
export const ANSWER = [
  { t: 'talk', id: 'aaaaaaaa-1', title: 'En elev' }, { t: 'step', name: 'find_programmes' }, { t: 'what', d: 'elektro, Asker' }, { t: 'ran' },
  { t: 'title', d: 'Elektro i Asker' },
  { t: 'text', d: 'Slik ser det ut:\n\n| Skole | Sjanse |\n|---|---|\n| [Asker](/akershus/asker) | 45 % |\n\nFristen er 1. mars' },
  { t: 'done', full: false }, { t: 'used', d: 0.01 },
];
export const TALKS = [['Omvalg i Rogaland', 0], ['Fortrinnsrett, frist og dokumentasjon', 1], ['Klasse 10B, trygge ønsker', 4]]
  .map(([title, days], i) => ({ id: `bbbbbbbb-${i}`, title, q: '', at: new Date(Date.now() - (days as number) * 864e5).toISOString() }));
export const serve = (page: Page, me: object) => page.route('**/api/radgiver', r => {
  const b = r.request().postDataJSON();
  return b.do === 'chat' ? r.fulfill({ contentType: 'application/x-ndjson', body: ANSWER.map(e => JSON.stringify(e)).join('\n') + '\n' })
    : r.fulfill({ json: b.do === 'me' ? me : b.do === 'verify' ? ME : b.do === 'talks' ? { talks: TALKS }
      : b.do === 'open' ? { ...TALKS[0], full: false, turns: [{ ask: 'Hvem kan velge om?', text: 'Svar.', steps: [], done: true }] } : { ok: true } });
});
