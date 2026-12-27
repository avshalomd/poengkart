/* The rådgiver view: a third page beside the map and the list, for the
   professionals the owner has invited. This file signs them in, shows the
   conversation, and gives the owner a page of invitations. It is fetched the
   first time the view opens (listview.ts setView), so the map's own first
   load does not grow by it.

   The server (server/app.ts, POST /api/radgiver) keeps no conversation. The
   tab does, in sessionStorage: `turns` is what is drawn, `history` is what
   the model has said and read, held exactly as it came and sent back with
   the next question. */
import { hasIdNumber, MAX_TEXT } from './advisor-shared';
import { onPoints, progKeyMap, setChoices } from './chance';
import { anyBySlug, md } from './chatmd';
import { esc, fmtAvg } from './helpers';
import { setView } from './listview';
import { tx } from './radgiver-text';
import { openSide } from './sidebar';
import { S } from './state';
import css from './styles/radgiver.css?inline';

type Me = { in: boolean; email?: string; name?: string; role?: string; work?: string; joined?: boolean; admin?: boolean };
type Source = { url: string; title: string };
type Turn = { ask: string; text: string; sources: Source[]; wishes?: number; error?: string; done?: boolean };
type Member = { email: string; name?: string; role?: string; work?: string; joined?: string; seen?: string; usd?: number; asked?: number };
type Page = 'load' | 'email' | 'code' | 'join' | 'chat' | 'account' | 'members' | 'down';

const STORE = 'pk-adv-chat';
const root = () => document.getElementById('advisor')!;
const q = <T extends HTMLElement = HTMLElement>(sel: string) => root().querySelector<T>(sel);

let me: Me = { in: false }, page: Page = 'load', email = '', said = '', bad = false;
let turns: Turn[] = [], history: unknown[] = [], full = false, draft = '';
let running: AbortController | null = null, step = '';
let team: { members: Member[]; month: number; cap: number } | null = null;
let putBack: (() => void) | null = null;

const post = (body: object, signal?: AbortSignal) => fetch('/api/radgiver', { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
/** Post, and read the answer: { error } where there is none to read. */
async function call(body: object): Promise<any> {
  try {
    const r = await post(body), j = await r.json().catch(() => ({ error: 'error' }));
    return r.ok ? j : { error: j.error || 'error' };
  } catch (e) { return { error: 'net' }; }
}
const errorText = (code: string) => (tx('errors') as Record<string, string>)[code] || (tx('errors') as Record<string, string>).error;

/* ---------- opening ---------- */

let opened = false;
export async function showAdvisor() {
  if (opened) { redraw(); return; }
  opened = true;
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
  try {
    const kept = JSON.parse(sessionStorage.getItem(STORE) || 'null');
    if (kept) ({ turns, history, full } = kept);
    email = sessionStorage.getItem('pk-adv-e') || '';
  } catch (e) {}
  root().addEventListener('click', onClick);
  root().addEventListener('submit', onSubmit);
  root().addEventListener('input', onInput);
  root().addEventListener('keydown', onKey);
  redraw();
  const r = await call({ do: 'me' });
  if (r.error) { said = errorText(r.error); go('down'); } else enter(r);
}
function enter(m: Me) {
  me = m;
  if (m.in) try { localStorage.setItem('pk-adv', '1'); } catch (e) {}
  // a conversation is the reader's own: it does not wait for the next one who signs in here
  if (!m.in) forgetChat();
  go(!m.in ? 'email' : m.joined ? 'chat' : 'join');
}
function leave() {
  try { localStorage.removeItem('pk-adv'); sessionStorage.removeItem('pk-adv-e'); } catch (e) {}
  forgetChat();
  me = { in: false }; page = 'email'; email = ''; opened = true;
  document.body.classList.remove('has-adv');
  setView(S.map ? 'map' : 'list');
}
function go(p: Page) {
  if (page !== p && p !== 'down') { said = ''; bad = false; }
  page = p;
  redraw();
  if (S.view !== 'adv') return;
  // on a phone the keyboard would cover the examples
  const first = p === 'chat' ? matchMedia('(pointer: fine)').matches && q('#adv-in') : q('input:not([type=checkbox])');
  if (first) first.focus({ preventScroll: true });
}

/* ---------- pages ---------- */

const field = (id: string, label: string, attrs: string, value = '') =>
  `<label for="${id}">${esc(label)}</label><input id="${id}" ${attrs} value="${esc(value)}">`;
const status = () => `<p class="said${bad ? ' bad' : ''}" role="status">${esc(said)}</p>`;
const terms = () => `<details class="fold"><summary>${esc(tx('termsMore'))}</summary>${(tx('termsText') as string[]).map(p => `<p>${esc(p)}</p>`).join('')}</details>`;
const who = () => `${field('adv-name', tx('name'), 'type="text" autocomplete="name" maxlength="80" required', me.name)}
  <label for="adv-role">${esc(tx('role'))}</label><select id="adv-role" required><option value="">${esc(tx('rolePick'))}</option>${
    Object.entries(tx('roles') as Record<string, string>).map(([k, v]) => `<option value="${k}"${me.role === k ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select>
  ${field('adv-work', tx('work'), 'type="text" autocomplete="organization" maxlength="120" required', me.work)}`;
const head = (title: string, links = '') => `<div class="ahead"><h2>${esc(title)}</h2><div class="links">${links}</div></div>`;
const link = (act: string, label: string) => `<button type="button" class="lnk" data-do="${act}">${esc(label)}</button>`;

function pageHtml(): string {
  switch (page) {
    case 'load': return head(tx('title')) + `<p class="lead">${esc(tx('loading'))}</p>`;
    case 'down': return head(tx('title')) + `<p class="lead" role="status">${esc(said)}</p><button type="button" class="go" data-do="reload">${esc(tx('retry'))}</button>`;
    case 'email': return head(tx('title')) + `<p class="lead">${esc(tx('inLead'))}</p><form data-form="email" novalidate>
      ${field('adv-email', tx('inEmail'), 'type="email" autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="254"', email)}
      <button class="go" type="submit">${esc(tx('inSend'))}</button>${status()}</form>`;
    case 'code': return head(tx('title')) + `<p class="lead">${esc(tx('codeSent', email))}</p><form data-form="code" novalidate>
      ${field('adv-code', tx('codeLabel'), 'type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8"')}
      <button class="go" type="submit">${esc(tx('codeGo'))}</button>${status()}</form>
      <div class="links">${link('again', tx('codeAgain'))}${link('other', tx('codeOther'))}</div>`;
    case 'join': return head(tx('joinHead')) + `<p class="lead">${esc(tx('joinLead'))}</p><form data-form="join" novalidate>${who()}
      <label class="check"><input type="checkbox" id="adv-terms"><span>${esc(tx('terms'))}</span></label>${terms()}
      <button class="go" type="submit">${esc(tx('joinGo'))}</button>${status()}</form>`;
    case 'account': return head(tx('account'), link('chat', tx('back'))) + `<p class="lead">${esc(tx('signedAs', me.email))}</p><form data-form="account" novalidate>${who()}
      <button class="go" type="submit">${esc(tx('save'))}</button>${status()}</form>${terms()}
      <div class="links">${link('out', tx('signOut'))}${link('forget', tx('forget'))}</div>`;
    case 'members': return head(tx('members'), link('chat', tx('back'))) + `<form data-form="invite" novalidate>
      ${field('adv-invite', tx('inviteLabel'), 'type="email" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="254"')}
      <button class="go" type="submit">${esc(tx('inviteGo'))}</button>${status()}</form>${team ? membersHtml() : `<p class="lead">${esc(tx('loading'))}</p>`}`;
  }
  return '';
}
const day = (iso?: string) => iso ? new Date(iso).toLocaleDateString(S.lang === 'en' ? 'en-GB' : 'nb-NO', { day: 'numeric', month: 'short', year: 'numeric' }) : '–';
const usd = (n = 0) => { const s = n.toFixed(2); return S.lang === 'en' ? s : s.replace('.', ','); };
function membersHtml(): string {
  return `<p class="note">${esc(tx('spent', usd(team!.month), team!.cap))}</p><div class="tblwrap"><table><thead><tr><th>${esc(tx('colWho'))}</th><th>${esc(tx('colSeen'))}</th><th class="num">${esc(tx('colAsked'))}</th><th class="num">${esc(tx('colUsd'))}</th></tr></thead><tbody>${
    team!.members.map(m => `<tr><td><b>${esc(m.name || m.email)}</b><span class="sub">${esc(m.joined ? [m.email, (tx('roles') as any)[m.role!], m.work].filter(Boolean).join(', ') : tx('notYet'))}</span>
      <span class="links">${m.joined ? '' : `<button type="button" class="lnk" data-do="resend" data-e="${esc(m.email)}">${esc(tx('resend'))}</button>`}${
        m.email === me.email ? '' : `<button type="button" class="lnk" data-do="revoke" data-e="${esc(m.email)}">${esc(tx('revoke'))}</button>`}</span></td>
      <td>${esc(day(m.seen))}</td><td class="num">${m.asked || 0}</td><td class="num">${usd(m.usd)}</td></tr>`).join('')}</tbody></table></div>`;
}

/* ---------- the conversation ---------- */

function turnHtml(t: Turn, last: boolean): string {
  const busy = last && !!running;
  const src = t.sources.length ? `<div class="src"><span>${esc(tx('sources'))}</span><ol>${t.sources.map(s => `<li><a href="${esc(s.url)}" target="_blank" rel="noopener">${esc(s.title)} ↗</a></li>`).join('')}</ol></div>` : '';
  const wishes = t.wishes ? `<p class="act"><span>${esc(tx('wishesSet', t.wishes))}</span>${last && putBack ? ` <button type="button" class="lnk" data-do="undo">${esc(tx('undo'))}</button>` : ''}</p>` : '';
  const err = t.error ? `<p class="said bad" role="alert">${esc(t.error === 'stopped' ? tx('stopped') : errorText(t.error))} ${last && !busy ? `<button type="button" class="lnk" data-do="retry">${esc(tx('retry'))}</button>` : ''}</p>` : '';
  return `<div class="me"><span class="vh">${esc(tx('you'))}: </span>${esc(t.ask)}</div><div class="bot">${md(t.text)}${wishes}${busy ? '' : src}${err}${
    busy ? `<p class="step">${esc(step || tx('thinking'))}</p>` : t.done && t.text ? `<button type="button" class="lnk copy" data-do="copy" data-i="${turns.indexOf(t)}">${esc(tx('copy'))}</button>` : ''}</div>`;
}
const chatHead = () => head(tx('title'), (turns.length ? link('fresh', tx('fresh')) : '') + (me.admin ? link('members', tx('members')) : '') + link('account', tx('account')));
function chatHtml(): string {
  const start = `<p class="lead">${esc(tx('hello'))}</p><p class="note" id="adv-try">${esc(tx('tryHead'))}</p><ul class="tries" aria-labelledby="adv-try">${
    (tx('examples') as string[]).map((x, i) => `<li><button type="button" data-do="try" data-i="${i}">${esc(x)}</button></li>`).join('')}</ul>`;
  return `<div class="talk">${chatHead()}<div id="adv-log">${turns.length ? '' : start}</div></div>
    <form data-form="ask" class="composer"><div class="box"><textarea id="adv-in" rows="1" maxlength="${MAX_TEXT}" aria-label="${esc(tx('ask'))}" placeholder="${esc(tx('ask'))}">${esc(draft)}</textarea>
    <button id="adv-send" type="submit"></button></div><p class="said bad" id="adv-said" role="status"></p><p class="note">${esc(tx('note'))}</p></form>`;
}
const UP = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/></svg>';
const SQUARE = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor"/></svg>';

export function redraw() {
  const el = root();
  el.classList.toggle('chatting', page === 'chat');
  const typed = [...el.querySelectorAll<HTMLInputElement>('input[type=text], input[type=email]')].map(i => [i.id, i.value]);
  el.innerHTML = `<div class="col">${page === 'chat' ? chatHtml() : `<div class="talk narrow">${pageHtml()}</div>`}</div>`;
  for (const [id, v] of typed) { const i = document.getElementById(id) as HTMLInputElement | null; if (i && !i.value) i.value = v; }
  if (page === 'chat') { drawAll(); grow(); }
}
function drawAll() {
  const log = q('#adv-log')!;
  if (turns.length) log.innerHTML = turns.map((t, i) => `<div class="turn">${turnHtml(t, i === turns.length - 1)}</div>`).join('') + (full && !running ? `<p class="note">${esc(tx('full'))}</p>` : '');
  controls();
  toEnd();
}
/** Only the answer being written changes while it comes. */
let frame = 0;
function drawLast() {
  if (frame) return;
  frame = requestAnimationFrame(() => {
    frame = 0;
    const el = root().querySelector('.turn:last-child'), t = turns[turns.length - 1];
    if (!el || !t || page !== 'chat') return;
    const stay = atEnd();
    el.innerHTML = turnHtml(t, true);
    if (stay) toEnd();
  });
}
const atEnd = () => { const el = q('.talk')!; return el.scrollHeight - el.scrollTop - el.clientHeight < 80; };
const toEnd = () => { const el = q('.talk'); if (el && turns.length) el.scrollTop = el.scrollHeight; };
function controls() {
  const b = q<HTMLButtonElement>('#adv-send'), i = q<HTMLTextAreaElement>('#adv-in');
  if (!b || !i) return;
  b.innerHTML = running ? SQUARE : UP;
  b.setAttribute('aria-label', running ? tx('stop') : tx('send'));
  b.title = running ? tx('stop') : tx('send');
  b.disabled = !running && (!i.value.trim() || full);
}
function grow() {
  const i = q<HTMLTextAreaElement>('#adv-in');
  if (!i) return;
  i.style.height = 'auto';
  i.style.height = Math.min(i.scrollHeight + 2, 220) + 'px';
}
function warn(code: string) { const p = q('#adv-said'); if (p) p.textContent = code ? errorText(code) : ''; }

const keep = () => { try { sessionStorage.setItem(STORE, JSON.stringify({ turns, history, full })); } catch (e) {} };
function forgetChat() {
  running?.abort();
  turns = []; history = []; full = false; draft = ''; putBack = null;
  try { sessionStorage.removeItem(STORE); } catch (e) {}
}

const context = () => ({ lang: S.lang, average: S.myPoints == null ? null : S.myPoints / 10, home: S.home || null, wishes: S.choices.slice(0, 12).map(c => ({ f: c.f, s: c.s, k: c.k })) });

async function ask(text: string) {
  const t: Turn = { ask: text, text: '', sources: [] };
  turns.push(t);
  const ac = running = new AbortController();
  step = ''; putBack = null;
  drawAll();
  try {
    const r = await post({ do: 'chat', text, history, context: context() }, ac.signal);
    if (!r.ok || !r.body) {
      const code = (await r.json().catch(() => ({}))).error || 'error';
      if (code === 'out') { running = null; turns.pop(); draft = text; keep(); me = { in: false }; go('email'); return; }
      t.error = code;
    } else {
      const read = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = '';
      for (;;) {
        const { value, done } = await read.read();
        const lines = (rest + (value || '')).split('\n');
        rest = lines.pop()!;
        for (const l of lines) if (l) event(t, JSON.parse(l));
        if (done) break;
      }
      if (!t.done && !t.error) t.error = 'net';
    }
  } catch (e) { t.error = ac.signal.aborted ? 'stopped' : 'net'; }
  if (running !== ac) return;       // a new conversation began meanwhile
  running = null;
  keep();
  if (page === 'chat' && q('#adv-log')) drawAll();
}
function event(t: Turn, e: any) {
  if (e.t === 'text') { t.text += e.d; step = ''; }
  else if (e.t === 'step') step = (tx('steps') as Record<string, string>)[e.name] || '';
  else if (e.t === 'cite') {
    let n = t.sources.findIndex(s => s.url === e.url);
    if (n < 0) n = t.sources.push({ url: e.url, title: e.title }) - 1;
    if (!t.text.endsWith(`[${n + 1}](${e.url})`)) t.text += ` [${n + 1}](${e.url})`;
  } else if (e.t === 'action') carryOut(t, e.action);
  else if (e.t === 'error') t.error = e.code;
  else if (e.t === 'done') { t.done = true; history.push(...e.append); full = e.full; }
  drawLast();
}
/** The model filled in the site's wish list, because it was asked to. */
function carryOut(t: Turn, a: any) {
  if (a.type !== 'wishes') return;
  const list = (a.wishes as { f: string; s: string; k: string }[]).filter(w => {
    const s = S.DATA?.schools.find(x => x.fylke === w.f && x.name === w.s);
    return s && s.programs.some(p => progKeyMap(s).get(p) === w.k);
  });
  if (!list.length) return;
  const was = S.choices.slice(), pts = S.myPoints;
  setChoices(list);
  if (a.average) onPoints(fmtAvg(a.average * 10));
  t.wishes = list.length;
  putBack = () => { setChoices(was); onPoints(pts == null ? '' : fmtAvg(pts)); };
}

/* ---------- presses ---------- */

const armed = new WeakSet<Element>();
/** The first press asks, on the button itself; the second one does it. */
function sure(b: HTMLElement, words: string): boolean {
  if (armed.has(b)) return true;
  armed.add(b);
  b.textContent = words;
  b.classList.add('sure');
  return false;
}
async function onClick(ev: Event) {
  const el = ev.target as HTMLElement, a = el.closest<HTMLAnchorElement>('a[data-school]');
  if (a) {
    const e = ev as MouseEvent, m = /^\/([^/]+)\/([^/]+)$/.exec(a.dataset.school!), s = m && anyBySlug(m[1], m[2]);
    if (!s || e.ctrlKey || e.metaKey || e.shiftKey) return;
    ev.preventDefault();
    openSide(s);
    return;
  }
  const b = el.closest<HTMLButtonElement>('button[data-do]');
  if (!b) return;
  switch (b.dataset.do) {
    case 'reload': { page = 'load'; redraw(); const r = await call({ do: 'me' }); if (r.error) { said = errorText(r.error); go('down'); } else enter(r); return; }
    case 'again': await call({ do: 'code', email, lang: S.lang }); bad = false; said = tx('codeSent', email); redraw(); return;
    case 'other': go('email'); return;
    case 'chat': go('chat'); return;
    case 'account': go('account'); return;
    case 'members': team = null; go('members'); showTeam(await call({ do: 'members' })); return;
    case 'out': await call({ do: 'out' }); leave(); return;
    case 'forget': if (sure(b, tx('forgetSure')) && !(await call({ do: 'forget' })).error) leave(); return;
    case 'resend': await invite(b.dataset.e!); return;
    case 'revoke': if (sure(b, tx('revokeSure'))) showTeam({ ...team, ...await call({ do: 'revoke', email: b.dataset.e }) }); return;
    case 'fresh': forgetChat(); running = null; go('chat'); return;
    case 'undo': putBack?.(); putBack = null; b.parentElement!.textContent = tx('undone'); turns[turns.length - 1].wishes = 0; keep(); return;
    case 'retry': { const t = turns.pop()!; ask(t.ask); return; }
    case 'copy': copy(b); return;
    case 'try': {
      const i = q<HTMLTextAreaElement>('#adv-in')!;
      i.value = draft = (tx('examples') as string[])[+b.dataset.i!];
      grow(); controls(); i.focus();
    }
  }
}
async function onSubmit(ev: Event) {
  ev.preventDefault();
  const f = ev.target as HTMLFormElement, kind = f.dataset.form, v = (id: string) => (q<HTMLInputElement>('#' + id)?.value || '').trim();
  if (kind === 'ask') {
    if (running) { running.abort(); return; }
    const text = v('adv-in');
    if (!text || full) return;
    if (hasIdNumber(text)) { warn('idnumber'); return; }
    if (text.length > MAX_TEXT) { warn('toolong'); return; }
    warn('');
    draft = ''; q<HTMLTextAreaElement>('#adv-in')!.value = ''; grow();
    ask(text);
    return;
  }
  const btn = f.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const say = (words: string, wrong = true) => { said = words; bad = wrong; const p = f.querySelector('.said'); if (p) { p.textContent = words; p.classList.toggle('bad', wrong); } };
  btn.disabled = true;
  try {
    if (kind === 'email') {
      email = v('adv-email').toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email)) { say(tx('inBadEmail')); return; }
      const r = await call({ do: 'code', email, lang: S.lang });
      if (r.error) say(r.error === 'email' ? tx('inBadEmail') : errorText(r.error)); else go('code');
    } else if (kind === 'code') {
      const r = await call({ do: 'verify', email, code: v('adv-code') });
      if (r.error) say(r.error === 'code' ? tx('codeBad') : errorText(r.error)); else enter(r);
    } else if (kind === 'join' || kind === 'account') {
      const r = await call({ do: 'profile', name: v('adv-name'), role: v('adv-role'), work: v('adv-work'), terms: kind === 'account' || q<HTMLInputElement>('#adv-terms')!.checked });
      if (r.error) say(r.error === 'profile' ? tx('joinBad') : errorText(r.error));
      else if (kind === 'join') enter(r); else { me = r; say(tx('saved'), false); }
    } else if (kind === 'invite') {
      const e = v('adv-invite').toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(e)) { say(tx('inBadEmail')); return; }
      q<HTMLInputElement>('#adv-invite')!.value = '';
      await invite(e);
    }
  } finally { btn.disabled = false; }
}
async function invite(e: string) {
  const r = await call({ do: 'invite', email: e, lang: S.lang });
  bad = !!r.error || !r.sent;
  said = r.error ? errorText(r.error) : r.sent ? tx('invited', e) : tx('inviteFail', e);
  showTeam(r.error ? team : { ...team, ...r });
}
function showTeam(r: any) {
  if (!r || r.error) { said = errorText(r?.error); bad = true; } else team = { month: 0, cap: 0, ...r };
  if (page === 'members') redraw();
}
function onInput(ev: Event) {
  if ((ev.target as HTMLElement).id !== 'adv-in') return;
  draft = (ev.target as HTMLTextAreaElement).value;
  warn(''); grow(); controls();
}
function onKey(ev: KeyboardEvent) {
  // Enter sends where there is a keyboard with a Shift to start a new line; on a phone it is a new line
  if ((ev.target as HTMLElement).id === 'adv-in' && ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && matchMedia('(pointer: fine)').matches) {
    ev.preventDefault();
    if (!running) (ev.target as HTMLTextAreaElement).form!.requestSubmit();
  }
}
/** The answer as it stands on the page: with its tables where they are pasted
    into a document or a mail, and as plain words where they are not. */
async function copy(b: HTMLElement) {
  const t = turns[+b.dataset.i!], html = md(t.text).replace(/href="\//g, `href="${location.origin}/`) + (t.sources.length ? `<p>${esc(tx('sources'))}:</p><ol>${t.sources.map(s => `<li><a href="${esc(s.url)}">${esc(s.title)}</a></li>`).join('')}</ol>` : '');
  const text = t.text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, l, u) => /^\d+$/.test(l) ? `(${l})` : u[0] === '/' ? l : `${l} (${u})`).replace(/\*\*/g, '')
    + (t.sources.length ? `\n\n${tx('sources')}:\n${t.sources.map((s, i) => `${i + 1}. ${s.title}, ${s.url}`).join('\n')}` : '');
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
  } catch (e) { try { await navigator.clipboard.writeText(text); } catch (e2) { return; } }
  b.textContent = tx('copied');
  setTimeout(() => { b.textContent = tx('copy'); }, 1600);
}
