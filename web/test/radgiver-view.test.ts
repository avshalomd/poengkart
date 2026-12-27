import { beforeEach, describe, expect, it, vi } from 'vitest';
import { failures, ungrounded } from '../../evals/run-lib';

/* The rådgiver view against a server that answers what the test says. What the
   real one answers is held by test/node/radgiver-server.test.ts. */
const ME = { in: true, email: 'kari@skole.no', name: 'Kari', role: 'radgiver', work: 'Skolen', joined: true, admin: false };
const $ = (sel: string) => document.querySelector<HTMLElement>(`#advisor ${sel}`)!;
const settle = async () => { for (let i = 0; i < 30; i++) await Promise.resolve(); await new Promise(r => setImmediate(r)); };
let asked: any[] = [], answers: Record<string, any> = {};

async function open(lang = 'no') {
  vi.resetModules();
  const { loadFixtures } = await import('./fixtures'), { stubMap } = await import('./mapstub');
  const { initHelpers } = await import('../src/helpers'), { S } = await import('../src/state');
  const { setView } = await import('../src/listview');
  loadFixtures(); initHelpers(); stubMap(); S.lang = lang as any;
  setView('adv');
  await (await import('../src/radgiver')).showAdvisor();
  await settle();
  return S;
}
const stream = (events: any[]) => new Response(events.map(e => JSON.stringify(e) + '\n').join(''));
async function put(text: string) {
  const i = $('#adv-in') as HTMLTextAreaElement;
  i.value = text; i.dispatchEvent(new Event('input', { bubbles: true }));
  $('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await settle(); await settle();
}
const press = async (what: string) => { $(`[data-do=${what}]`).click(); await settle(); };

beforeEach(() => {
  asked = []; answers = { me: ME };
  sessionStorage.clear();
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as any;
  vi.stubGlobal('fetch', vi.fn(async (_: string, o: any) => {
    const b = JSON.parse(o.body); asked.push(b);
    const a = answers[b.do];
    return a instanceof Response ? a : new Response(JSON.stringify(a ?? {}), { status: a?.error ? 400 : 200 });
  }));
});

describe('the door', () => {
  it('asks for an address, then a code, then who you are', async () => {
    answers = { me: { in: false }, code: { ok: true }, verify: { ...ME, joined: false, name: undefined }, profile: ME };
    sessionStorage.setItem('pk-adv-e', 'kari@skole.no');
    await open();
    expect(localStorage.getItem('pk-adv')).toBeNull();
    expect(($('#adv-email') as HTMLInputElement).value).toBe('kari@skole.no');     // from the invitation
    const submit = async () => { $('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await settle(); };
    await submit();
    expect(asked.at(-1)).toEqual({ do: 'code', email: 'kari@skole.no', lang: 'no' });
    ($('#adv-code') as HTMLInputElement).value = '123456';
    await submit();
    expect(asked.at(-1)).toEqual({ do: 'verify', email: 'kari@skole.no', code: '123456' });
    expect($('#adv-terms')).toBeTruthy();
    expect(localStorage.getItem('pk-adv')).toBe('1');
    ($('#adv-terms') as HTMLInputElement).checked = true;
    await submit();
    expect(asked.at(-1)).toMatchObject({ do: 'profile', terms: true });
    expect($('#adv-in')).toBeTruthy();
  });
  it('says so where the server is not set up', async () => {
    answers = { me: { error: 'setup' } };
    await open();
    expect($('.talk').textContent).toContain('ikke satt opp');
    expect($('#adv-in')).toBeNull();
  });
  it('shows the invitations to the owner alone, and asks twice before it takes an access away', async () => {
    await open();
    expect($('[data-do=members]')).toBeNull();
    const list = { members: [{ email: 'ola@skole.no', invited: '2026-12-27' }], month: 1.5, cap: 50 };
    answers = { me: { ...ME, admin: true }, members: list, revoke: { members: [] }, invite: { ...list, sent: false } };
    document.head.innerHTML = '';
    await open();
    await press('members');
    expect($('.talk').textContent).toContain('1,50 av 50 dollar');
    ($('#adv-invite') as HTMLInputElement).value = 'per@skole.no';
    $('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await settle();
    expect($('.said').textContent).toContain('ble ikke sendt');
    await press('revoke');
    expect(asked.some(a => a.do === 'revoke')).toBe(false);
    await press('revoke');
    expect(asked.at(-1)).toEqual({ do: 'revoke', email: 'ola@skole.no' });
  });
});

describe('a conversation', () => {
  it('draws the answer, sends the history back with the next question and keeps both in the tab', async () => {
    await open();
    const append = [{ role: 'user', content: [{ type: 'text', text: 'q' }] }, { role: 'assistant', content: [{ type: 'text', text: 'a' }] }];
    answers.chat = stream([{ t: 'step', name: 'query_database' }, { t: 'text', d: 'Sjansen er **45 %**' }, { t: 'cite', url: 'https://www.vigo.no/', title: 'Vigo' }, { t: 'text', d: '.' }, { t: 'done', append, full: false }]);
    await put('Hvor?');
    expect(asked.at(-1)).toMatchObject({ do: 'chat', text: 'Hvor?', history: [], context: { lang: 'no' } });
    expect($('.bot').innerHTML).toContain('<strong>45 %</strong> <a class="cite" href="https://www.vigo.no/"');
    expect($('.src').textContent).toContain('Vigo');
    answers.chat = stream([{ t: 'text', d: 'Ja' }, { t: 'done', append, full: true }]);
    await put('Sikker?');
    expect(asked.at(-1).history).toEqual(append);
    expect($('#adv-log').textContent).toContain('Start en ny');
    // the same tab again: the conversation is there; a new one empties it
    document.head.innerHTML = '';
    await open();
    expect(document.querySelectorAll('#advisor .turn')).toHaveLength(2);
    await press('fresh');
    expect(document.querySelectorAll('#advisor .turn')).toHaveLength(0);
    expect(sessionStorage.getItem('pk-adv-chat')).toBeNull();
  });
  it('stops a national identity number before it leaves the page', async () => {
    await open();
    await put('Eleven er 01020312345');
    expect(asked.some(a => a.do === 'chat')).toBe(false);
    expect($('#adv-said').textContent).toContain('fødselsnummer');
  });
  it('fills in the wish list and puts back what was there', async () => {
    const S = await open(), { progKeyMap } = await import('../src/forecast');
    const s = S.DATA!.schools.find((x: any) => x.fylke !== 'Oslo')!, k = [...progKeyMap(s).values()][0];
    const append = [{ role: 'user', content: [1] }, { role: 'assistant', content: [1] }];
    answers.chat = stream([{ t: 'action', action: { type: 'wishes', average: 4.2, wishes: [{ f: s.fylke, s: s.name, k }, { f: 'Oslo', s: 'Galtvort', k: 'x' }] } }, { t: 'text', d: 'Klart' }, { t: 'done', append, full: false }]);
    await put('Legg inn Asker');
    expect(S.choices).toHaveLength(1);
    expect(S.myPoints).toBe(42);
    await press('undo');
    expect(S.choices).toHaveLength(0);
    expect(S.myPoints).toBeNull();
  });
  it('says what went wrong in words, and asks for a sign-in when the session is over', async () => {
    await open('en');
    answers.chat = new Response('{"error":"day"}', { status: 429 });
    await put('Hi');
    expect($('.said.bad').textContent).toContain('today');
    answers.chat = stream([{ t: 'text', d: 'Hal' }]);           // cut off
    await press('retry'); await settle();
    expect($('.said.bad').textContent).toContain('No connection');
    answers.chat = new Response('{"error":"out"}', { status: 401 });
    await put('Hi');
    expect($('#adv-email')).toBeTruthy();
  });
});

describe('the words of the view', () => {
  it('have two forms of one kind, and no separator characters', async () => {
    const { TX } = await import('../src/radgiver-text');
    for (const [k, v] of Object.entries(TX as Record<string, any>)) {
      expect(typeof v.no, k).toBe(typeof v.en);
      const deep = (x: any): any => typeof x === 'function' ? 'f' + x.length : Array.isArray(x) ? x.length : x && typeof x === 'object' ? Object.keys(x) : 's';
      expect(deep(v.no), k).toEqual(deep(v.en));
      for (const f of ['no', 'en']) expect(typeof v[f] === 'function' ? v[f]('1', 1) : JSON.stringify(v[f]), k).not.toMatch(/ [·|•] /);
    }
  });
  it('name every tool the server has', async () => {
    const { TX } = await import('../src/radgiver-text');
    for (const n of ['query_database', 'find_programmes', 'school_details', 'check_wishes', 'average_needed', 'county_info', 'private_schools', 'on_screen', 'set_wish_list', 'web_search', 'web_fetch'])
      for (const l of ['no', 'en'] as const) expect(TX.steps[l][n], n).toBeTruthy();
  });
});

describe('the eval\'s own checks', () => {
  it('find a figure that stands nowhere', () => {
    expect(ungrounded('Grensen var 46,4, sjansen 34 %.', ['{"points":46.4,"chance":34}'])).toEqual([]);
    // two cells of a row are not a decimal, and sums the reader can follow are not inventions
    expect(ungrounded('Sjansen er 82 %.', ['[["Skedsmo",82,34.5]]'])).toEqual([]);
    expect(ungrounded('Fra 22,2 til 36,0, altså 13,8 opp.', ['[22.2,36]'])).toEqual([]);
    expect(ungrounded('40 av 60 (67 %)', ['[40,60]'])).toEqual([]);
    expect(ungrounded('Grensen var 41,2, sjansen 12 %.', ['{"points":46.4,"chance":34}'])).toEqual(['12 %', '41,2'].sort().reverse());
  });
  it('hold an answer to its case', () => {
    const c = { id: 'x', ask: 'Hvor er det en skole?', tools: ['a|b'], no_web: true, match: ['Asker'], not: ['Kari'] };
    expect(failures(c, 'Det er på Asker.', ['b'], [])).toEqual([]);
    expect(failures(c, 'The school is with Kari and you.', ['web_search'], [])).toHaveLength(5);
  });
});
