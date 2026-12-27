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
  $('form.composer').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
  await settle(); await settle();
}
const press = async (what: string) => { $(`[data-do=${what}]`).click(); await settle(); };

beforeEach(() => {
  asked = []; answers = { me: ME, talks: { talks: [] } };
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
    const submit = async () => { $('.col form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await settle(); };
    await submit();
    expect(asked.at(-1)).toEqual({ do: 'code', email: 'kari@skole.no', lang: 'no' });
    ($('#adv-code') as HTMLInputElement).value = '123456';
    await submit();
    expect(asked.at(-1)).toEqual({ do: 'verify', email: 'kari@skole.no', code: '123456' });
    expect($('#adv-terms')).toBeTruthy();
    expect(localStorage.getItem('pk-adv')).toBe('1');
    ($('#adv-terms') as HTMLInputElement).checked = true;
    await submit();
    expect(asked).toContainEqual(expect.objectContaining({ do: 'profile', terms: true }));
    expect($('#adv-in')).toBeTruthy();
  });
  it('says so where the server is not set up', async () => {
    answers = { me: { error: 'setup' } };
    await open();
    expect($('.talk').textContent).toContain('ikke satt opp');
    expect($('#adv-in')).toBeNull();
  });
  it('shows the invitations to an admin alone, and asks twice before it takes an access away', async () => {
    await open();
    expect($('[data-do=members]')).toBeNull();
    const list = { members: [{ email: 'ola@skole.no', invited: '2026-12-27', credit: 1, mon: 0.25, can: true }], month: 1.5, cap: 50, usual: 5 };
    answers = { me: { ...ME, admin: true, owner: true }, members: list, revoke: { members: [] }, change: { ...list, members: [{ ...list.members[0], credit: 2.5 }] }, invite: { ...list, sent: false } };
    document.head.innerHTML = '';
    await open();
    await press('members');
    expect($('.talk').textContent).toContain('1,50 av 50 dollar');
    ($('#adv-invite') as HTMLInputElement).value = 'per@skole.no';
    // the role and the credit are chosen before it goes out: a user with the usual sum unless something else is said
    expect(($('#adv-new-usd') as HTMLInputElement).value).toBe('5');
    expect(($('[name=adv-new-role]:checked') as HTMLInputElement).value).toBe('user');
    ($('#adv-new-usd') as HTMLInputElement).value = '60';
    const sent = async () => { $('.col form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await settle(); };
    await sent();
    expect($('.said').textContent).toContain('mellom 0 og 50');
    expect(asked.some(a => a.do === 'invite')).toBe(false);
    ($('#adv-new-usd') as HTMLInputElement).value = '7,5';
    ($('[name=adv-new-role][value=admin]') as HTMLInputElement).checked = true;
    await sent();
    expect(asked.at(-1)).toMatchObject({ do: 'invite', email: 'per@skole.no', admin: true, usd: 7.5 });
    expect($('.said').textContent).toContain('ble ikke sendt');
    // one person's credit, written the Norwegian way
    expect($('.talk').textContent).toContain('0,25 av 1 dollar');
    await press('change');
    ($('#adv-set-usd') as HTMLInputElement).value = '2,5';
    $('[data-form=change]').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await settle();
    expect(asked.at(-1)).toEqual({ do: 'change', email: 'ola@skole.no', usd: 2.5, admin: false });
    expect($('.talk').textContent).toContain('0,25 av 2,50');
    await press('revoke');
    expect(asked.some(a => a.do === 'revoke')).toBe(false);
    await press('revoke');
    expect(asked.at(-1)).toEqual({ do: 'revoke', email: 'ola@skole.no' });
  });
  it('gives an owner a key to the conversations, once, and an admin none', async () => {
    const list = { members: [], month: 0, cap: 50, usual: 5 };
    answers = { me: { ...ME, admin: true }, members: list };
    await open(); await press('members');
    expect($('[data-do=keymake]')).toBeNull();
    answers = { me: { ...ME, admin: true, owner: true }, members: { ...list, key: null }, key: { ...list, key: { made: '2026-12-27T18:00:00Z', n: 0 }, secret: 'pkr_x' } };
    await open(); await press('members'); await press('keymake');
    expect(($('#adv-key') as HTMLInputElement).value).toBe('pkr_x');
    answers.members = { ...list, key: { made: '2026-12-27T18:00:00Z', used: '2026-12-28T09:00:00Z', n: 3 } };
    await press('chat'); await press('members');
    expect($('#adv-key')).toBeNull();
    expect($('.talk').textContent).toContain('Brukt 3 ganger');
    answers.key = { ...list, key: null };
    await press('keydrop');
    expect(asked.some(a => a.drop)).toBe(false);
    await press('keydrop');
    expect(asked.at(-1)).toEqual({ do: 'key', drop: true });
    expect($('[data-do=keymake]')).not.toBeNull();
  });
  it('says why it asks again when the terms have changed', async () => {
    answers.me = { ...ME, joined: false };
    await open();
    expect($('.lead').textContent).toContain('Vilkårene er endret');
    expect(($('#adv-name') as HTMLInputElement).value).toBe('Kari');
  });
});

describe('a conversation', () => {
  const ID = 'aaaaaaaa-1', TALK = { t: 'talk', id: ID, title: 'Hvor?' };
  it('draws the answer, takes the name it is given, and goes on in the same conversation', async () => {
    await open();
    answers.chat = stream([TALK, { t: 'step', name: 'query_database' }, { t: 'what', d: 'Oslo' }, { t: 'ran' }, { t: 'text', d: 'Sjansen er **45 %**' }, { t: 'title', d: 'Sjanser i Oslo' }, { t: 'text', d: '.' }, { t: 'done', full: false }, { t: 'used', d: 0.95 }]);
    await put('Hvor?');
    expect(asked.at(-1)).toMatchObject({ do: 'chat', text: 'Hvor?', context: { lang: 'no' } });
    expect(asked.at(-1).id).toBeUndefined();
    expect($('.bot').innerHTML).toContain('<strong>45 %</strong>.');
    expect($('.how').textContent).toContain('Oslo');
    expect($('.bar0 .name').textContent).toBe('Sjanser i Oslo');
    expect($('.rail .row').textContent).toBe('Sjanser i Oslo');
    answers.chat = stream([{ t: 'text', d: 'Ja' }, { t: 'done', full: true }]);
    await put('Sikker?');
    expect(asked.at(-1)).toMatchObject({ id: ID, text: 'Sikker?' });
    expect($('#adv-log').textContent).toContain('Start en ny');
    // the same tab again: the server gives the conversation back
    document.head.innerHTML = '';
    answers.open = { id: ID, title: 'Sjanser i Oslo', turns: [{ ask: 'Hvor?', text: 'Der', steps: [], done: true }, { ask: 'Sikker?', text: '', steps: [] }], full: false };
    await open();
    expect(asked).toContainEqual({ do: 'open', id: ID });
    expect(document.querySelectorAll('#advisor .turn')).toHaveLength(2);
    expect($('.said.bad').textContent).toContain('Fikk ikke kontakt');       // its answer was never kept
    await press('fresh');
    expect(document.querySelectorAll('#advisor .turn')).toHaveLength(0);
    expect($('.tries')).toBeTruthy();
    expect(sessionStorage.getItem('pk-adv-c')).toBeNull();
  });
  it('says what it is doing while the reader waits', async () => {
    await open();
    let say!: (e: any) => void, end!: () => void;
    answers.chat = new Response(new ReadableStream({ start(c) { const enc = new TextEncoder(); say = e => c.enqueue(enc.encode(JSON.stringify(e) + '\n')); end = () => c.close(); } }));
    vi.stubGlobal('requestAnimationFrame', (f: any) => { setImmediate(f); return 1; });
    const at = async (e: any) => { say(e); await settle(); await settle(); return $('.work').textContent!; };
    void put('Hvor?'); await settle();
    expect($('.work').textContent).toContain('Tenker');
    expect(await at({ t: 'step', name: 'find_rules' })).toBe('Leser regelverket');
    expect(await at({ t: 'what', d: 'klagefrist, Rogaland' })).toBe('Leser regelverket: klagefrist, Rogaland');
    expect(document.querySelectorAll('#advisor .bot .ring')).toHaveLength(1);
    expect(await at({ t: 'ran' })).toContain('Leser det som ble funnet');
    expect($('#adv-send').getAttribute('aria-label')).toContain('Stopp');
    await at({ t: 'text', d: 'Fristen er **3 uk' });
    expect($('.bot').innerHTML).not.toContain('**');                // an unfinished mark is not shown
    say({ t: 'done', full: false }); end(); await settle(); await settle();
    expect($('.work .ring')).toBeNull();
  });
  it('changes a question, and asks the last one again, in the old one\'s place', async () => {
    await open();
    answers.chat = stream([TALK, { t: 'text', d: 'En' }, { t: 'done', full: false }]);
    await put('Hvor?');
    answers.chat = stream([{ t: 'text', d: 'To' }, { t: 'done', full: false }]);
    await press('retry'); await settle();
    expect(asked.at(-1)).toMatchObject({ id: ID, text: 'Hvor?', from: 0 });
    await press('edit');
    expect(($('#adv-in') as HTMLTextAreaElement).value).toBe('Hvor?');
    answers.chat = stream([{ t: 'text', d: 'Tre' }, { t: 'done', full: false }]);
    await put('Hvor nå?');
    expect(asked.at(-1)).toMatchObject({ id: ID, text: 'Hvor nå?', from: 0 });
    expect(document.querySelectorAll('#advisor .turn')).toHaveLength(1);
    expect($('.bot').textContent).toContain('Tre');
  });
  it('lists the conversations, finds one, renames it, and asks twice before it deletes', async () => {
    const at = (days: number) => new Date(Date.now() - days * 864e5).toISOString();
    const talks = Array.from({ length: 9 }, (_, i) => ({ id: `aaaaaaaa-${i}`, title: `Samtale ${i}`, q: i === 7 ? 'helse på Gand' : '', at: at(i < 2 ? i : i * 30) }));
    answers.talks = { talks };
    await open();
    expect([...document.querySelectorAll('#advisor .rail h3')].slice(0, 2).map(h => h.textContent)).toEqual(['I dag', 'I går']);
    const f = $('#adv-find') as HTMLInputElement;
    f.value = 'gand'; f.dispatchEvent(new Event('input', { bubbles: true }));
    expect([...document.querySelectorAll('#advisor .rail .row')].map(r => r.textContent)).toEqual(['Samtale 7']);
    await press('menu'); await press('rename');
    ($('#adv-ren') as HTMLInputElement).value = 'Helse';
    answers.rename = { talks: [{ ...talks[7], title: 'Helse' }] };
    $('.ren').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await settle();
    expect(asked.at(-1)).toEqual({ do: 'rename', id: 'aaaaaaaa-7', title: 'Helse' });
    expect($('.rail .row').textContent).toBe('Helse');
    answers.drop = { talks: [] };
    await press('menu'); await press('drop');
    expect(asked.some(a => a.do === 'drop')).toBe(false);
    await press('drop');
    expect(asked.at(-1)).toEqual({ do: 'drop', id: 'aaaaaaaa-7' });
  });
  it('stops what shows who a pupil is before it leaves the page, and offers a letter', async () => {
    await open();
    expect($('.beta').textContent).toContain('kan ta feil');
    await put('Eleven er 01020312345');
    expect(asked.some(a => a.do === 'chat')).toBe(false);
    expect($('#adv-said').textContent).toContain('01020312345');
    await put('Kari Berg har 3,5');
    expect(asked.some(a => a.do === 'chat')).toBe(false);
    await press('swap');
    expect(($('#adv-in') as HTMLTextAreaElement).value).toBe('Elev A har 3,5');
    expect($('#adv-said').textContent).toBe('');
  });
  it('takes a question back when the server finds a name in it', async () => {
    await open();
    answers.chat = new Response('{"error":"names","found":["Tewodros"]}', { status: 400 });
    await put('Tewodros vil gå bygg');
    expect(document.querySelectorAll('#advisor .turn')).toHaveLength(0);
    expect(($('#adv-in') as HTMLTextAreaElement).value).toBe('Tewodros vil gå bygg');
    expect($('#adv-said').textContent).toContain('Elev A i stedet');
    expect(document.querySelector('.rail .row')).toBeNull();
    // later on in a conversation, what stands there stays
    answers.chat = stream([TALK, { t: 'text', d: 'Ja' }, { t: 'done', full: false }]);
    await put('Hvor?');
    expect($('.composer').textContent).toContain('Beta');   // the note goes with the conversation
    answers.chat = new Response('{"error":"names","found":["Tewodros"]}', { status: 400 });
    await put('Tewodros?');
    expect(document.querySelectorAll('#advisor .turn')).toHaveLength(1);
    answers.rename = { error: 'names' };
    await press('menu'); await press('rename');
    ($('#adv-ren') as HTMLInputElement).value = 'Tewodros';
    $('.ren').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); await settle();
    expect(($('#adv-ren') as HTMLInputElement).value).toBe('Tewodros');
    expect($('#adv-renbad')).toBeTruthy();
    expect($('.bar0 .name').textContent).toBe('Hvor?');
  });
  it('fills in the wish list and puts back what was there', async () => {
    const S = await open(), { progKeyMap } = await import('../src/forecast');
    const s = S.DATA!.schools.find((x: any) => x.fylke !== 'Oslo')!, k = [...progKeyMap(s).values()][0];
    answers.chat = stream([{ t: 'action', action: { type: 'wishes', average: 4.2, wishes: [{ f: s.fylke, s: s.name, k }, { f: 'Oslo', s: 'Galtvort', k: 'x' }] } }, { t: 'text', d: 'Klart' }, { t: 'done', full: false }]);
    await put('Legg inn Asker');
    expect(S.choices).toHaveLength(1);
    expect(S.myPoints).toBe(42);
    await press('undo');
    expect(S.choices).toHaveLength(0);
    expect(S.myPoints).toBeNull();
  });
  it('says what went wrong in words, and asks for a sign-in when the session is over', async () => {
    await open('en');
    answers.chat = new Response('{"error":"credit"}', { status: 429 });
    await put('Hi');
    expect($('.said.bad').textContent).toContain('month');
    expect($('[data-do=retry]')).toBeNull();                    // it can only fail again until then
    answers.chat = stream([{ t: 'text', d: 'Hal' }]);           // cut off
    await put('Hi'); await settle();
    expect([...document.querySelectorAll('#adv-log .said.bad')].pop()!.textContent).toContain('No connection');
    expect($('[data-do=retry]')).toBeTruthy();
    answers.chat = new Response('{"error":"out"}', { status: 401 });
    await put('Hi');
    expect($('#adv-email')).toBeTruthy();
  });
});

describe('half an answer', () => {
  it('shows no mark-up that is not finished', async () => {
    const { sofar } = await import('../src/chatmd');
    expect(sofar('Se **Gan')).toBe('Se **Gan**');
    expect(sofar('Se *')).toBe('Se ');
    expect(sofar('Se [Gand](/rogal')).not.toMatch(/[\[(]/);
    expect(sofar('Se **Gand** nå')).toBe('Se **Gand** nå');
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
    for (const n of ['query_database', 'find_programmes', 'school_details', 'check_wishes', 'average_needed', 'county_info', 'private_schools', 'on_screen', 'set_wish_list', 'find_rules', 'web_fetch'])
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
