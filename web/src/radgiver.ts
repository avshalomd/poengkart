/* The rådgiver view: a third page beside the map and the list, for the
   professionals the owner has invited. This file signs them in, shows their
   conversations, and gives the owner a page of invitations. It is fetched the
   first time the view opens (listview.ts setView), so the map's own first
   load does not grow by it.

   The conversations are kept on the reader's account (server/talks.ts). Those
   opened or begun here are also in `open`, each with its own request, so an
   answer goes on coming while the reader looks at another conversation. */
import { firstWords, MAX_TEXT, take, TERMS, type TalkInfo, type Turn } from './advisor-shared';
import { onPoints, progKeyMap, setChoices } from './chance';
import { anyBySlug, md, sofar } from './chatmd';
import { esc, fmtAvg } from './helpers';
import { identifiers, withLetters } from './identity';
import { setView } from './listview';
import { chartHtml, chartTip } from './radgiver-chart';
import { tx } from './radgiver-text';
import { listLayout, openSide } from './sidebar';
import { S } from './state';
import { moving, morph, Pace, wholeWords, wrapWords } from './radgiver-flow';
import css from './styles/radgiver.css?inline';

type Me = { in: boolean; email?: string; name?: string; role?: string; work?: string; joined?: boolean; admin?: boolean; owner?: boolean; used?: number };
type Member = { email: string; name?: string; role?: string; work?: string; joined?: string; seen?: string; asked?: number; mon?: number; credit?: number; admin?: boolean; owner?: boolean; can?: boolean; by?: string };
type Page = 'load' | 'email' | 'code' | 'join' | 'chat' | 'talks' | 'account' | 'members' | 'down';
/** A conversation on this page. It has no id until the server has given it one. */
interface Talk { id: string; title: string; turns: Turn[]; full: boolean; run?: AbortController | null; since: number; shown: number; pace: Pace }

const HERE = 'pk-adv-c';
const root = () => document.getElementById('advisor')!;
const q = <T extends HTMLElement = HTMLElement>(sel: string) => root().querySelector<T>(sel);

let me: Me = { in: false }, page: Page = 'load', email = '', said = '', bad = false;
const blank = (): Talk => ({ id: '', title: '', turns: [], full: false, since: 0, shown: 0, pace: new Pace() });
let cur = blank(), draft = '', editing = -1;
const open = new Map<string, Talk>();
let list: TalkInfo[] | null = null, find = '', menu = '', naming = '', badName = '';
let swap = '';      // the question with letters for the names that were found in it
let team: { members: Member[]; month: number; cap: number; usual: number; key?: { made: string; used?: string; n: number } | null; secret?: string } | null = null, pay = '';
let putBack: { t: Turn; go: () => void } | null = null;

const post = (body: object, signal?: AbortSignal) => fetch('/api/radgiver', { method: 'POST', signal, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
/** Post, and read the answer: { error } where there is none to read. */
async function call(body: object): Promise<any> {
  try {
    const r = await post(body), j = await r.json().catch(() => ({ error: 'error' }));
    return r.ok ? j : { error: j.error || 'error' };
  } catch (e) { return { error: 'net' }; }
}
const errorText = (code: string) => (tx('errors') as Record<string, string>)[code] || (tx('errors') as Record<string, string>).error;
/** Beside the conversation, or a page of their own where there is no room. */
const railed = () => document.body.classList.contains('lv-wide');

/* ---------- opening ---------- */

let opened = false;
export async function showAdvisor() {
  if (opened) {
    // back from the map or the list, where the reader was in the conversation
    const at = top, end = stick;
    redraw();
    const el = q('.talk');
    if (el && !end && page === 'chat') { el.scrollTop = at; stick = false; downButton(); }
    return;
  }
  opened = true;
  document.head.append(Object.assign(document.createElement('style'), { textContent: css }));
  try { email = sessionStorage.getItem('pk-adv-e') || ''; } catch (e) {}
  const el = root();
  el.addEventListener('click', onClick);
  el.addEventListener('submit', onSubmit);
  el.addEventListener('input', onInput);
  el.addEventListener('keydown', onKey);
  el.addEventListener('pointerover', chartTip);
  el.addEventListener('pointerdown', chartTip);
  el.addEventListener('scroll', e => { if ((e.target as HTMLElement).classList?.contains('talk')) scrolled(e.target as HTMLElement); }, true);
  for (const kind of ['wheel', 'touchmove']) el.addEventListener(kind, () => { stick = false; }, { passive: true });
  let was = listLayout();
  addEventListener('resize', () => { if (S.view !== 'adv') return; placeRail(); const now = listLayout(); if (now !== was) { was = now; if (page === 'talks' && railed()) go('chat'); else redraw(); } else if (!cur.run && wide !== chartWidth() && cur.turns.some(t => t.charts)) { const y = q('.talk')?.scrollTop || 0; drawAll(); if (q('.talk')) q('.talk')!.scrollTop = y; } });
  redraw();
  const r = await call({ do: 'me' });
  if (r.error) { said = errorText(r.error); go('down'); } else await enter(r);
}
async function enter(m: Me) {
  if (me.email !== m.email) forget();
  me = m;
  if (m.in) try { localStorage.setItem('pk-adv', '1'); } catch (e) {}
  if (!m.in || !m.joined) { go(m.in ? 'join' : 'email'); return; }
  let id = '';
  try { id = sessionStorage.getItem(HERE) || ''; } catch (e) {}
  go('chat');
  // the conversation this tab was in, and the list, side by side
  await Promise.all([refresh(), id ? show(id, true) : null]);
}
async function refresh() {
  const r = await call({ do: 'talks' });
  if (r.talks) { list = r.talks; drawRail(); if (page === 'talks') redraw(); }
}
/** Nothing of one reader stays for the next who signs in here. */
function forget() {
  for (const c of [cur, ...open.values()]) c.run?.abort();
  open.clear(); cur = blank(); list = null; draft = find = menu = naming = ''; editing = -1; putBack = null; team = null;
}
function leave() {
  try { localStorage.removeItem('pk-adv'); sessionStorage.removeItem('pk-adv-e'); sessionStorage.removeItem(HERE); } catch (e) {}
  forget();
  me = { in: false }; page = 'email'; email = '';
  document.body.classList.remove('has-adv');
  setView(S.map ? 'map' : 'list');
}
function go(p: Page) {
  if (page !== p && p !== 'down') { said = ''; bad = false; }
  page = p; menu = naming = badName = pay = '';
  redraw();
  if (S.view !== 'adv' || p === 'talks' || p === 'account') return;
  // on a phone the keyboard would cover the examples
  const first = p === 'chat' || p === 'members' ? matchMedia('(pointer: fine)').matches && q(p === 'chat' ? '#adv-in' : '#adv-invite') : q('.col input:not([type=checkbox])');
  if (first) first.focus({ preventScroll: true });
}
/** Look at a saved conversation. */
async function show(id: string, quiet = false) {
  let c = open.get(id);
  if (!c) {
    const r = await call({ do: 'open', id });
    if (r.error) {
      if (r.error === 'gone') { try { sessionStorage.removeItem(HERE); } catch (e) {} if (quiet) return; await refresh(); }
      if (page === 'talks' && r.error !== 'gone') {         // the list stays, and says it under the name that was pressed
        const b = q(`.col .rows [data-do=talk][data-id="${id}"]`);
        b?.querySelector('.ring')?.remove(); root().querySelectorAll('.rows .said').forEach(e => e.remove());
        b?.closest('li')?.insertAdjacentHTML('beforeend', `<p class="said bad" role="alert">${esc(errorText(r.error))}</p>`);
        q('.col .rows .said')?.scrollIntoView({ block: 'nearest' });
        return;
      }
      if (!quiet) { cur = blank(); go('chat'); warn(r.error); }
      return;
    }
    // a question whose answer was never kept: the tab closed, or the line broke
    for (const t of r.turns) if (!t.done && !t.error) t.error = 'net';
    c = { ...blank(), id, title: r.title, turns: r.turns, full: r.full };
    open.set(id, c);
  }
  enterTalk(c);
}
function enterTalk(c: Talk) {
  cur = c; editing = -1; putBack = null;
  try { if (c.id) sessionStorage.setItem(HERE, c.id); else sessionStorage.removeItem(HERE); } catch (e) {}
  go('chat');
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

const locale = () => S.lang === 'en' ? 'en-GB' : 'nb-NO';
/** «Du har brukt 3 % av kvoten …» */
function usedText(): string {
  const d = new Date();
  return tx('used', Math.round((me.used || 0) * 100), new Date(d.getFullYear(), d.getMonth() + 1, 1).toLocaleDateString(locale(), { day: 'numeric', month: 'long' }));
}
function pageHtml(): string {
  switch (page) {
    case 'load': return head(tx('title')) + `<p class="lead">${esc(tx('loading'))}</p>`;
    case 'down': return head(tx('title')) + `<p class="lead" role="status">${esc(said)}</p><button type="button" class="go" data-do="reload">${esc(tx('reload'))}</button>`;
    case 'email': return head(tx('title')) + `<p class="lead">${esc(tx('inLead'))}</p><form data-form="email" novalidate>
      ${field('adv-email', tx('inEmail'), 'type="email" autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="254"', email)}
      <button class="go" type="submit">${esc(tx('inSend'))}</button>${status()}</form>`;
    case 'code': return head(tx('title')) + `<p class="lead">${esc(tx('codeSent', email))}</p><form data-form="code" novalidate>
      ${field('adv-code', tx('codeLabel'), 'type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="8"')}
      <button class="go" type="submit">${esc(tx('codeGo'))}</button>${status()}</form>
      <div class="links">${link('again', tx('codeAgain'))}${link('other', tx('codeOther'))}</div>`;
    case 'join': return head(tx('joinHead')) + `<p class="lead">${esc(tx(me.name ? 'joinAgain' : 'joinLead'))}</p><form data-form="join" novalidate>${who()}
      <label class="check"><input type="checkbox" id="adv-terms"><span>${esc(tx('terms'))}</span></label>${terms()}
      <button class="go" type="submit">${esc(tx('joinGo'))}</button>${status()}</form>`;
    case 'talks': return head(tx('talks'), link('chat', tx('back'))) + talksHtml();
    case 'account': return head(tx('account'), link('chat', tx('back'))) + `<p class="lead">${esc(tx('signedAs', me.email))}</p>
      <p class="quota">${esc(usedText())}</p><div class="bar" aria-hidden="true"><i style="width:${Math.max(1, Math.round((me.used || 0) * 100))}%"></i></div><form data-form="account" novalidate>${who()}
      <button class="go" type="submit">${esc(tx('save'))}</button>${status()}</form>${terms()}
      <div class="links">${link('out', tx('signOut'))}${link('dropall', tx('dropAll'))}${link('forget', tx('forget'))}</div>`;
    case 'members': return head(tx('members'), link('chat', tx('back'))) + (!team ? `<p class="lead">${esc(bad ? said : tx('loading'))} ${bad ? link('members', tx('reload')) : ''}</p>` : `<form data-form="invite" novalidate>
      ${field('adv-invite', tx('inviteLabel'), 'type="email" autocomplete="off" autocapitalize="off" spellcheck="false" maxlength="254"')}
      ${access('adv-new', false, team.usual)}
      <button class="go" type="submit">${esc(tx('inviteGo'))}</button>${status()}</form>${membersHtml()}${me.owner ? keyHtml() : ''}`);
  }
  return '';
}
const day = (iso?: string) => iso ? new Date(iso).toLocaleDateString(locale(), { day: 'numeric', month: 'short', year: 'numeric' }) : '–';
const usd = (n = 0) => { const s = n.toFixed(Number.isInteger(n) ? 0 : 2); return S.lang === 'en' ? s : s.replace('.', ','); };
/** What a person is given: a user or an admin (an owner's choice), and dollars a month. */
const access = (id: string, admin: boolean, credit?: number, owner = false) => (me.owner && !owner ? `<fieldset class="role"><legend>${esc(tx('roleLabel'))}</legend>${
    ([['user', !admin], ['admin', admin]] as const).map(([k, on]) => `<label><input type="radio" name="${id}-role" value="${k}"${on ? ' checked' : ''}><span>${esc(tx(k))}</span></label>`).join('')}</fieldset>${id === 'adv-new' ? `<p class="note">${esc(tx('adminNote'))}</p>` : ''}` : '')
  + `<label for="${id}-usd">${esc(tx('creditLabel'))}</label><input id="${id}-usd" class="sum" type="text" inputmode="decimal" autocomplete="off" maxlength="6" value="${usd(credit)}">`;
/** What the form says, as the server wants it. Nothing about the role where it could not be chosen. */
function given(f: HTMLElement, id: string) {
  const s = q<HTMLInputElement>(`#${id}-usd`)!.value.trim(), n = Number(s.replace(',', '.')), r = f.querySelector<HTMLInputElement>('.role [value=admin]');
  return s && n >= 0 && n <= team!.cap ? { usd: n, ...(r ? { admin: r.checked } : {}) } : null;
}
function membersHtml(): string {
  const act = (a: string, e: string, label: string) => `<button type="button" class="lnk" data-do="${a}" data-e="${esc(e)}">${esc(label)}</button>`;
  return `<p class="note">${esc(tx('spent', usd(team!.month), team!.cap))}</p><div class="tblwrap people"><table><thead><tr><th>${esc(tx('colWho'))}</th><th>${esc(tx('colSeen'))}</th><th class="num">${esc(tx('colAsked'))}</th><th class="num">${esc(tx('colUsd'))}</th></tr></thead><tbody>${
    team!.members.map(m => `<tr><td><b>${esc(m.name || m.email)}</b>${m.owner || m.admin ? ` <span class="tag">${esc(tx(m.owner ? 'owner' : 'admin'))}</span>` : ''}<span class="sub">${esc(m.joined ? [m.email, (tx('roles') as any)[m.role!], m.work].filter(Boolean).join(', ') : tx('notYet'))}</span>${
      m.by && m.by !== me.email ? `<span class="sub">${esc(tx('by', m.by))}</span>` : ''}
      ${m.can ? `<span class="links">${act('change', m.email, tx('change'))}${m.joined ? '' : act('resend', m.email, tx('resend'))}${m.owner ? '' : act('revoke', m.email, tx('revoke'))}</span>` : ''}</td>
      <td data-l="${esc(tx('colSeen'))}">${esc(day(m.seen))}</td><td class="num" data-l="${esc(tx('colAsked'))}">${m.asked || 0}</td><td class="num" data-l="${esc(tx('colUsd'))}">${esc(tx('ofCredit', usd(m.mon), usd(m.credit)))}</td></tr>${
      pay === m.email ? `<tr class="set"><td colspan="4"><form data-form="change" data-e="${esc(m.email)}" novalidate>${access('adv-set', !!m.admin, m.credit, m.owner)}<button class="go" type="submit">${esc(tx('save'))}</button><p class="said" role="status"></p></form></td></tr>` : ''}`).join('')}</tbody></table></div>`;
}

/** An owner's key to the conversations: made, shown once, closed again. */
function keyHtml(): string {
  const k = team!.key, s = team!.secret;
  return `<h3 class="lead">${esc(tx('keyHead'))}</h3><p class="note" style="margin-bottom:8px">${esc(tx('keyWhat'))}</p>${
    s ? `<input id="adv-key" type="text" readonly aria-label="${esc(tx('keyLabel'))}" value="${esc(s)}"><p class="note" role="status" style="margin:8px 0">${esc(tx('keyOnce'))}</p>`
      : k ? `<p class="note">${esc(tx('keyUsed', day(k.made), day(k.used), k.n))}</p>` : ''}
    <div class="links">${s ? link('keycopy', tx('keyCopy')) : ''}${k ? link('keynew', tx('keyNew')) + link('keydrop', tx('keyDrop')) : link('keymake', tx('keyMake'))}</div>`;
}

/* ---------- the list of conversations ---------- */

const icon = (d: string) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICON = {
  up: icon('<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>'), down: icon('<path d="M12 5v14M5.5 12.5 12 19l6.5-6.5"/>'),
  stop: icon('<rect x="7" y="7" width="10" height="10" rx="1.5" fill="currentColor"/>'),
  plus: icon('<path d="M12 5v14M5 12h14"/>'), menu: icon('<path d="M4 7h16M4 12h16M4 17h10"/>'), dots: icon('<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3"/>'),
  copy: icon('<rect x="9" y="9" width="11" height="11" rx="2.5"/><path d="M5 15V6.5A2.5 2.5 0 0 1 7.5 4H15"/>'),
  again: icon('<path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v4.5h-4.5"/>'), pen: icon('<path d="M4 20l1-4.5L16 4.5l3.5 3.5L8.5 19z"/>'), tick: icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>'),
};
const round = (act: string, ic: keyof typeof ICON, label: string, more = '') => `<button type="button" class="ico" data-do="${act}" aria-label="${esc(label)}" title="${esc(label)}"${more}>${ICON[ic]}</button>`;

/** «I dag», «I går», the last week and month, then month by month. */
function group(at: string): string {
  const d = new Date(at), now = new Date(), days = Math.round((new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 864e5);
  const [today, yesterday, week, month] = tx('when') as string[];
  if (days < 31) return days < 1 ? today : days < 2 ? yesterday : days < 8 ? week : month;
  const m = d.toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
  return m[0].toUpperCase() + m.slice(1);
}
function rowHtml(t: TalkInfo): string {
  const here = t.id === cur.id && page === 'chat', busy = !!open.get(t.id)?.run;
  if (naming === t.id) return `<li class="on"><form data-form="rename" data-id="${esc(t.id)}" class="ren" novalidate><input id="adv-ren" type="text" maxlength="80" aria-label="${esc(tx('renameLabel'))}" value="${esc(badName || t.title)}"${badName ? ' aria-invalid="true" aria-describedby="adv-renbad"' : ''}>${badName ? `<p class="said bad" id="adv-renbad" role="alert">${esc(tx('namesTitle'))}</p>` : ''}<div class="links"><button type="submit" class="lnk">${esc(tx('renameSave'))}</button>${link('unname', tx('cancel'))}</div></form></li>`;
  return `<li${here ? ' class="on"' : ''}><button type="button" class="row" data-do="talk" data-id="${esc(t.id)}"${here ? ' aria-current="true"' : ''}><span>${esc(t.title)}</span>${busy ? `<i class="ring"></i><span class="vh">${esc(tx('answering'))}</span>` : ''}</button>${
    round('menu', 'dots', tx('more', t.title), ` data-id="${esc(t.id)}" aria-expanded="${menu === t.id}"`)}${
    menu === t.id ? `<div class="links">${[['rename', tx('rename')], ['drop', tx('drop')]].map(([a, l]) => `<button type="button" class="lnk" data-do="${a}" data-id="${esc(t.id)}">${esc(l)}</button>`).join('')}</div>` : ''}</li>`;
}
function rowsHtml(): string {
  if (!list) return `<p class="note">${esc(tx('loading'))}</p>`;
  if (!list.length) return `<p class="note">${esc(tx('talksNone'))}</p>`;
  const want = find.toLowerCase().split(/\s+/).filter(Boolean);
  const rows = list.filter(t => { const s = `${t.title} ${t.q}`.toLowerCase(); return want.every(w => s.includes(w)); });
  if (!rows.length) return `<p class="note">${esc(tx('talksNoHit'))}</p>`;
  let last = '', out = '';
  for (const t of rows) {
    const g = group(t.at);
    if (g !== last) { out += `${last ? '</ul>' : ''}<h3>${esc(g)}</h3><ul>`; last = g; }
    out += rowHtml(t);
  }
  return out + '</ul>';
}
function talksHtml(): string {
  return `<button type="button" class="new" data-do="fresh">${ICON.plus}<span>${esc(tx('fresh'))}</span></button>${
    list && list.length > 7 ? `<input id="adv-find" type="search" autocorrect="off" autocapitalize="off" enterkeyhint="search" aria-label="${esc(tx('talksFind'))}" placeholder="${esc(tx('talksFind'))}" value="${esc(find)}">` : ''}
    <nav class="rows" aria-label="${esc(tx('talks'))}">${rowsHtml()}</nav>
    <div class="links foot">${me.admin ? link('members', tx('members')) : ''}${link('account', tx('account'))}</div>`;
}
/** Draw the list again where it stands, and leave the rest of the page alone. */
function drawRail() {
  const box = q(page === 'talks' ? '.col .rows' : '.rail .rows');
  if (!box) return;
  if (!q('#adv-find') && list && list.length > 7 && !naming) { const r = q('.rail'); if (r && page !== 'talks') { r.innerHTML = talksHtml(); return; } }
  const f = document.activeElement as HTMLElement | null, key = f && box.contains(f) ? `[data-do=${f.dataset.do}][data-id="${f.dataset.id}"]` : '';
  const typed = q<HTMLInputElement>('#adv-ren')?.value;     // an answer may come in while a name is being written
  box.innerHTML = rowsHtml();
  if (naming) { const i = q<HTMLInputElement>('#adv-ren'); i?.focus(); if (i && typed != null) i.value = typed; else i?.select(); } else if (key) box.querySelector<HTMLElement>(key)?.focus();
}
/** What a press opened in the list, clear of the links that stand at its foot. */
const rowInSight = () => q('.col .rows li:has(> .links, .ren)')?.scrollIntoView({ block: 'nearest' });
/** The list begins under the panel the page keeps docked there. */
function placeRail() {
  const p = document.getElementById('panel'), r = q('.rail'), t = q('.talk');
  // the scrollbar's own width, so the answer ends where the box under it does
  if (t) t.style.setProperty('--bar', `${t.offsetWidth - t.clientWidth}px`);
  if (r && p && railed()) r.style.setProperty('--rail-top', `${Math.round(p.getBoundingClientRect().bottom - root().getBoundingClientRect().top)}px`);
}
/** Put a conversation first in the list, under the name it has now. */
function upsert(c: Talk) {
  if (!c.id) return;
  const was = list?.find(t => t.id === c.id);
  list = [{ id: c.id, title: c.title, q: was?.q || c.turns[0]?.ask.slice(0, 200) || '', at: new Date().toISOString() }, ...(list || []).filter(t => t.id !== c.id)];
  drawRail();
}

/* ---------- the conversation ---------- */

const MARK = { ring: '<i class="ring"></i>', tick: ICON.tick };
const stepText = (s: { n: string; w?: string }) => `${(tx('steps') as Record<string, string>)[s.n] || s.n}${s.w ? `: ${s.w}` : ''}`;
/** What it has done and is doing now. */
function workHtml(c: Talk, t: Turn): string {
  const secs = Math.floor((Date.now() - c.since) / 1000), clock = secs > 3 ? ` <span class="secs">${esc(tx('secs', secs))}</span>` : '';
  const now = t.steps.some(s => !s.ok) ? '' : t.text ? tx('writing') : t.steps.length ? tx('reading') : tx('thinking');
  return `<ul class="work">${t.steps.map((s, i) => `<li>${s.ok ? MARK.tick : MARK.ring}<span>${esc(stepText(s))}${!now && i === t.steps.length - 1 ? clock : ''}</span></li>`).join('')}${
    now ? `<li>${MARK.ring}<span>${esc(now)}${clock}</span></li>` : ''}</ul>`;
}
/** The room a chart has: the column, less its edges. */
const chartWidth = () => { const el = q('#adv-log'); return Math.round(Math.min(640, el?.clientWidth || 640)); };
let wide = 0;       // as the charts on the page were drawn
function turnHtml(c: Talk, i: number, text = c.turns[i].text): string {
  const t = c.turns[i], last = i === c.turns.length - 1, busy = last && !!c.run;
  const wishes = t.wishes ? `<p class="act"><span>${esc(tx('wishesSet', t.wishes))}</span>${putBack?.t === t ? ` <button type="button" class="lnk" data-do="undo">${esc(tx('undo'))}</button>` : ''}</p>` : '';
  const err = t.error ? `<p class="said${t.error === 'stopped' ? '' : ' bad'}" role="alert">${esc(t.error === 'stopped' ? tx('stopped') : errorText(t.error))} ${last && !busy && !['credit', 'month', 'setup'].includes(t.error) ? link('retry', tx('retry')) : ''}</p>` : '';
  const how = !busy && t.steps.length ? `<details class="how"><summary>${esc(tx('how', t.steps.length))}</summary><ul class="work">${t.steps.map(s => `<li>${MARK.tick}<span>${esc(stepText(s))}</span></li>`).join('')}</ul></details>` : '';
  const at = ` data-i="${i}"`, charts = t.charts ? t.charts.map(x => chartHtml(x, wide = chartWidth())).join('') : '';
  return `<div class="ask">${c.run ? '' : round('edit', 'pen', tx('edit'), at)}<div class="me"><span class="vh">${esc(tx('you'))}: </span>${esc(t.ask)}</div></div>
    <div class="bot${busy ? ' live' : ''}"><div class="drawn">${charts}</div><div class="md">${md(busy || t.error ? sofar(text) : text)}</div>${wishes}${err}${
    busy ? workHtml(c, t) : `${how}${t.done && t.text ? `<div class="tools">${round('copy', 'copy', tx('copy'), at)}${last ? round('retry', 'again', tx('again')) : ''}</div>` : ''}`}</div>`;
}
/** What one can ask about, the box to write in, and examples. No greeting: the reader came to ask. */
const hello = () => `<h2>${esc(tx('hello'))}</h2><p class="lead">${esc(tx('helloFor'))}</p><p class="beta"><b>${esc(tx('beta'))}</b> <span>${esc(tx('betaText'))}</span></p>`;
const tries = () => `<div class="tries"><p class="note" id="adv-try">${esc(tx('tryHead'))}</p><ul aria-labelledby="adv-try">${
  (tx('examples') as string[][]).map(([name, x], i) => `<li><button type="button" data-do="try" data-i="${i}"><b>${esc(name)}</b><span>${esc(x)}</span></button></li>`).join('')}</ul></div>`;
/** One line: near the end of the credit, that comes first. */
const footText = () => (me.used || 0) >= 0.9 ? usedText() : cur.turns.length ? tx('note') : '';
function chatHtml(): string {
  // the first page says it at more length under its greeting
  const fresh = !cur.turns.length, foot = footText();
  return `<div class="bar0">${round('list', 'menu', tx('talks'))}<h2 class="name">${esc(fresh ? '' : cur.title)}</h2>${round('fresh', 'plus', tx('fresh'), fresh ? ' disabled' : '')}</div>
    <div class="talk" tabindex="0" role="region" aria-label="${esc(tx('talk'))}"><div id="adv-log">${fresh ? hello() : ''}</div></div>
    <form data-form="ask" class="composer"><button type="button" class="ico toend" data-do="down" aria-label="${esc(tx('down'))}" title="${esc(tx('down'))}" hidden>${ICON.down}</button>
    <p class="note edit" ${editing < 0 ? 'hidden' : ''}>${esc(tx('editing'))} ${link('unedit', tx('cancel'))}</p>
    <div class="box"><textarea id="adv-in" rows="1" maxlength="${MAX_TEXT}" aria-label="${esc(tx('ask'))}" placeholder="${esc(tx('ask'))}">${esc(draft)}</textarea>
    <button id="adv-send" type="submit"></button></div><p class="said bad" id="adv-said" role="status"></p><p class="note" id="adv-foot"${foot ? '' : ' hidden'}>${esc(foot)}</p></form>${fresh ? tries() : ''}`;
}

let drawn: Page | '' = '', drawnTalk: Talk | null = null;     // the page as it was drawn last: the same one again keeps its place
export function redraw() {
  const el = root(), inside = page === 'chat' || page === 'talks' || page === 'account' || page === 'members';
  el.classList.toggle('chatting', page === 'chat');
  const was = page !== 'chat' && page === drawn ? q('.talk')?.scrollTop || 0 : 0;
  const at = page === 'chat' && drawn === 'chat' && drawnTalk === cur && !stick ? top : -1, writing = document.activeElement?.id === 'adv-in';
  drawn = page; drawnTalk = cur;
  const typed = [...el.querySelectorAll<HTMLInputElement>('.col input[type=text], .col input[type=email]')].map(i => [i.id, i.value]);
  el.innerHTML = `${inside ? `<aside class="rail">${talksHtml()}</aside>` : ''}<div class="col${page === 'chat' && !cur.turns.length ? ' hello' : ''}">${page === 'chat' ? chatHtml() : `<div class="talk narrow">${pageHtml()}</div>`}</div>`;
  for (const [id, v] of typed) { const i = document.getElementById(id) as HTMLInputElement | null; if (i && !i.value) i.value = v; }
  placeRail();
  if (page === 'chat') {
    drawAll(); grow();
    if (at >= 0) { q('.talk')!.scrollTop = at; stick = false; downButton(); }
    if (writing) q('#adv-in')?.focus({ preventScroll: true });
  } else if (was) q('.talk')!.scrollTop = was;
}
function drawAll(mend = false) {
  const log = q('#adv-log')!, html = !cur.turns.length ? '' : cur.turns.map((_, i) => `<div class="turn">${turnHtml(cur, i)}</div>`).join('') + (cur.full && !cur.run ? `<p class="note">${esc(tx('full'))}</p><button type="button" class="new more" data-do="fresh">${ICON.plus}<span>${esc(tx('fresh'))}</span></button>` : '');
  seen = '';
  // what has come of an answer under way is there at once when the page is drawn again
  if (cur.run) cur.shown = cur.pace.shown = cur.turns[cur.turns.length - 1].text.length;
  // a chart that is still being drawn goes on where it was
  if (html && mend) { const next = log.cloneNode() as Element; next.innerHTML = html; morph(log, next); } else if (html) log.innerHTML = html;
  const live = cur.run && moving() && log.querySelector('.live .md');
  if (live) wrapWords(live);
  controls();
  toEnd();
}
/** While an answer comes, only its own turn is drawn, and what is there already
    stays (radgiver-flow.ts). Without movement it is drawn once for what came. */
let frame = 0, seen = '', stick = true;
function animate() {
  if (!frame) frame = requestAnimationFrame(step);
}
function step(now: number) {
  frame = 0;
  const c = cur, t = c.turns[c.turns.length - 1], el = root().querySelector('.turn:last-child');
  if (!c.run || !t || !el || page !== 'chat') return;
  const flow = moving(), text = flow ? wholeWords(t.text, c.pace.at(now, t.text.length, !!t.done)) : t.text;
  c.shown = flow ? c.pace.shown : t.text.length;
  const html = turnHtml(c, c.turns.length - 1, text);
  if (html !== seen) {
    seen = html;
    const next = document.createElement('div');
    next.className = el.className; next.innerHTML = html;
    if (flow) wrapWords(next.querySelector('.md')!);
    morph(el, next);
  }
  if (stick) follow(flow); else downButton();
  if (flow) animate();
}
/** The reader's own hand lets go of the newest line, until they are back at it. */
let top = 0;
function scrolled(el: HTMLElement) {
  if (el.scrollHeight - el.clientHeight - el.scrollTop < 24) stick = true; else if (el.scrollTop < top) stick = false;
  top = el.scrollTop;
  downButton();
}
/** Keep the newest line in sight: a little of the way each frame. */
function follow(soft: boolean) {
  const el = q('.talk');
  if (!el) return;
  const left = el.scrollHeight - el.clientHeight - el.scrollTop;
  if (left > 0) el.scrollTop += soft ? Math.max(1, left * 0.14) : left;
  downButton();
}
/** Do something that moves the conversation at once, and let the eye follow:
    what was there slides from where it stood to where it now is. */
function glide(i: number, change: () => void) {
  const place = () => q(`.turn:nth-child(${i + 1}) .ask`)?.getBoundingClientRect().top, was = place();
  change();
  const is = place();
  if (!moving() || was === undefined || is === undefined || Math.abs(was - is) < 2) return;
  q('#adv-log')!.animate([{ transform: `translateY(${Math.max(-320, Math.min(320, was - is))}px)` }, { transform: 'none' }], { duration: 320, easing: 'cubic-bezier(.2, .75, .2, 1)' });
}
/** The last words are let out before the answer is put down as finished. */
async function letOut(c: Talk, t: Turn) {
  const until = Date.now() + 1500;
  while (moving() && !document.hidden && cur === c && page === 'chat' && c.shown < t.text.length && Date.now() < until) await new Promise(r => setTimeout(r, 40));
  if (!moving() || document.hidden || cur !== c || page !== 'chat') return;
  // the last word and the chart come to rest first; the ring turns for ever
  const under = (root().querySelector('.live')?.getAnimations?.({ subtree: true }) || []).filter(a => a.effect?.getTiming().iterations !== Infinity);
  await Promise.race([Promise.allSettled(under.map(a => a.finished)), new Promise(r => setTimeout(r, 1500))]);
}
const atEnd = () => { const el = q('.talk'); return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 80; };
const toEnd = () => { const el = q('.talk'); if (el && cur.turns.length) { el.scrollTop = el.scrollHeight; top = el.scrollTop; } downButton(); };
function downButton() { const b = q('.toend'); if (b) b.hidden = !cur.turns.length || atEnd() || (!!cur.run && stick); }
function controls() {
  const b = q<HTMLButtonElement>('#adv-send'), i = q<HTMLTextAreaElement>('#adv-in');
  if (!b || !i) return;
  b.innerHTML = cur.run ? ICON.stop : ICON.up;
  b.setAttribute('aria-label', cur.run ? tx('stop') : tx('send'));
  b.title = cur.run ? tx('stop') : tx('send');
  b.disabled = !cur.run && (!i.value.trim() || (cur.full && editing < 0));
}
function grow() {
  const i = q<HTMLTextAreaElement>('#adv-in');
  if (!i) return;
  const end = atEnd();
  i.style.height = 'auto';
  i.style.height = Math.min(i.scrollHeight + 2, 220) + 'px';
  // a line more in the box is a line less over it: the end of the talk stays in sight
  if (end && !cur.run) toEnd(); else downButton();
}
function warn(code: string) { const p = q('#adv-said'); if (p) p.textContent = code ? errorText(code) : ''; }
/** The question shows who somebody is: say what, and offer letters instead. */
function warnNames(text: string, found: string[]) {
  const p = q('#adv-said'), to = withLetters(text, found, tx('pupil'));
  if (!p) return;
  swap = to.text;
  p.innerHTML = `${esc(tx('names', found.join(', ')))} ${to.names.length ? esc(tx('namesSchool')) + ' ' : ''}${link('swap', tx('namesSwap', to.names.join(', ')))}`;
}

const context = () => ({ lang: S.lang, average: S.myPoints == null ? null : S.myPoints / 10, home: S.home || null, wishes: S.choices.slice(0, 12).map(c => ({ f: c.f, s: c.s, k: c.k })) });

/** Ask in a conversation; `from` puts the question in the place of an older one. */
async function ask(c: Talk, text: string, from = c.turns.length) {
  const before = c.turns, name = c.title, kept = before.length, t: Turn = { ask: text, text: '', steps: [] };
  c.turns = [...c.turns.slice(0, from), t];
  c.title ||= firstWords(text);
  const ac = c.run = new AbortController(), fresh = c.turns.length === 1;
  c.since = Date.now(); c.shown = 0; c.pace = new Pace(); stick = true; editing = -1; putBack = null;
  if (fresh) redraw(); else glide(c.turns.length - 2, drawAll);
  const clock = setInterval(() => { if (cur === c) animate(); }, 1000);
  try {
    const r = await post({ do: 'chat', text, ...(c.id ? { id: c.id } : {}), ...(from < kept ? { from } : {}), context: context() }, ac.signal);
    if (!r.ok || !r.body) {
      const no = await r.json().catch(() => ({})), code = no.error || 'error';
      if (code === 'names') {
        // the question goes back in the box, and the conversation is as it was
        c.turns = before; c.title = name; c.run = null;
        if (cur !== c || page !== 'chat') { if (cur === c) draft = text; return; }
        editing = from < kept ? from : -1; draft = text;
        redraw();
        warnNames(text, no.found);
        q('#adv-in')?.focus();
        return;
      }
      // the terms changed while this page was open: the question waits in the box
      if (code === 'profile') { c.turns = before; c.title = name; c.run = null; draft = text; await enter({ ...me, joined: false }); return; }
      if (code === 'out') { forget(); draft = text; me = { in: false }; go('email'); return; }
      t.error = code;
    } else {
      const read = r.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = '';
      for (;;) {
        const { value, done } = await read.read();
        const lines = (rest + (value || '')).split('\n');
        rest = lines.pop()!;
        for (const l of lines) if (l) event(c, t, JSON.parse(l));
        if (done) break;
      }
      if (!t.done && !t.error) t.error = 'net';
      if (t.done) await letOut(c, t);
    }
  } catch (e) { t.error = ac.signal.aborted ? 'stopped' : 'net'; } finally { clearInterval(clock); }
  if (c.run !== ac) return;
  c.run = null;
  upsert(c);
  if (cur === c && page === 'chat' && q('#adv-log')) glide(c.turns.length - 1, () => { const at = q('.talk')!.scrollTop; drawAll(true); if (!stick) { q('.talk')!.scrollTop = at; downButton(); } });
}
function event(c: Talk, t: Turn, e: any) {
  if (e.t === 'talk') { c.id = e.id; c.title = e.title; open.set(c.id, c); if (cur === c) try { sessionStorage.setItem(HERE, c.id); } catch (x) {} upsert(c); }
  else if (e.t === 'title') { c.title = e.d; upsert(c); const h = cur === c && q('.bar0 .name'); if (h) h.textContent = c.title; }
  else if (e.t === 'used') { me.used = e.d; const p = q('#adv-foot'); if (p) { p.textContent = footText(); p.hidden = !p.textContent; } }
  else if (e.t === 'action' && e.action.type === 'wishes') carryOut(t, e.action);
  else { take(t, e); if (e.t === 'done') c.full = e.full; }
  if (cur === c) animate();
}
/** The model filled in the site's wish list, because it was asked to. */
function carryOut(t: Turn, a: any) {
  if (a.type !== 'wishes') return;
  const wishes = (a.wishes as { f: string; s: string; k: string }[]).filter(w => {
    const s = S.DATA?.schools.find(x => x.fylke === w.f && x.name === w.s);
    return s && s.programs.some(p => progKeyMap(s).get(p) === w.k);
  });
  if (!wishes.length) return;
  const was = S.choices.slice(), pts = S.myPoints;
  setChoices(wishes);
  if (a.average) onPoints(fmtAvg(a.average * 10));
  t.wishes = wishes.length;
  putBack = { t, go: () => { setChoices(was); onPoints(pts == null ? '' : fmtAvg(pts)); } };
}

/* ---------- presses ---------- */

const armed = new WeakSet<Element>();
/** The first press asks, on the button itself; the second one does it. */
function sure(b: HTMLElement, words: string): boolean {
  if (armed.has(b)) return true;
  armed.add(b);
  b.textContent = words;
  b.classList.add('sure');
  b.scrollIntoView({ block: 'nearest' });      // the longer words may have wrapped under the edge
  return false;
}
function write(text: string) {
  const i = q<HTMLTextAreaElement>('#adv-in')!;
  i.value = draft = text;
  grow(); controls(); i.focus();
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
  const id = b.dataset.id || '';
  switch (b.dataset.do) {
    case 'reload': { page = 'load'; redraw(); const r = await call({ do: 'me' }); if (r.error) { said = errorText(r.error); go('down'); } else await enter(r); return; }
    case 'again': {
      const r = await call({ do: 'code', email, lang: S.lang });
      bad = !!r.error; said = r.error ? errorText(r.error) : tx('codeNew');
      if (q<HTMLInputElement>('#adv-code')) q<HTMLInputElement>('#adv-code')!.value = '';     // the old one is no good now
      redraw();
      return;
    }
    case 'other': go('email'); return;
    case 'chat': go('chat'); return;
    case 'list': go('talks'); return;
    case 'account': go('account'); return;
    case 'members': team = null; go('members'); showTeam(await call({ do: 'members' })); if (page === 'members') go('members'); return;
    case 'out': await call({ do: 'out' }); leave(); return;
    case 'forget': {
      if (!sure(b, tx('forgetSure'))) return;
      const r = await call({ do: 'forget' });
      if (r.error) b.textContent = errorText(r.error); else leave();
      return;
    }
    case 'resend': {
      const e = b.dataset.e!;
      await invite(e);
      // the form's own line is at the top of the page: the answer stands where the press was
      const now = [...root().querySelectorAll<HTMLElement>('[data-do=resend]')].find(x => x.dataset.e === e);
      if (now) now.textContent = bad ? said : tx('resent');
      return;
    }
    case 'change': pay = pay === b.dataset.e ? '' : b.dataset.e!; said = ''; redraw(); q('#adv-set-usd')?.focus(); return;
    case 'revoke': if (sure(b, tx('revokeSure'))) showTeam({ ...team, ...await call({ do: 'revoke', email: b.dataset.e }) }); return;
    case 'keymake': case 'keynew':
      if (b.dataset.do === 'keynew' && !sure(b, tx('keyNewSure'))) return;
      showTeam(await call({ do: 'key' })); q<HTMLInputElement>('#adv-key')?.select(); q('[data-do=keycopy]')?.scrollIntoView({ block: 'nearest' }); return;
    case 'keydrop': if (sure(b, tx('keyDropSure'))) showTeam(await call({ do: 'key', drop: true })); return;
    case 'keycopy': try { await navigator.clipboard.writeText(team!.secret!); b.textContent = tx('copied'); } catch (e) { q<HTMLInputElement>('#adv-key')?.select(); } return;
    // the conversations
    case 'fresh': enterTalk(blank()); return;
    case 'talk': if (!open.get(id)) b.insertAdjacentHTML('beforeend', '<i class="ring"></i>'); await show(id); return;
    case 'menu': menu = menu === id ? '' : id; naming = ''; drawRail(); rowInSight(); return;
    case 'rename': naming = id; menu = badName = ''; drawRail(); rowInSight(); return;
    case 'unname': { const was = naming; naming = badName = ''; drawRail(); q(`${page === 'talks' ? '.col' : '.rail'} [data-do=menu][data-id="${was}"]`)?.focus({ preventScroll: true }); return; }
    case 'swap': write(swap); warn(''); return;
    case 'drop': {
      if (!sure(b, tx('dropSure'))) return;
      const r = await call({ do: 'drop', id });
      if (r.error) { b.textContent = errorText(r.error); return; }
      open.get(id)?.run?.abort(); open.delete(id);
      list = r.talks; menu = '';
      if (cur.id === id) { if (page === 'chat') enterTalk(blank()); else cur = blank(); }
      drawRail();
      return;
    }
    case 'dropall': {
      if (!sure(b, tx('dropAllSure'))) return;
      const r = await call({ do: 'dropall' });
      if (r.error) { b.textContent = errorText(r.error); return; }
      forget(); list = []; said = tx('dropped'); bad = false; redraw();
      return;
    }
    // one turn
    case 'undo': putBack?.go(); if (putBack) putBack.t.wishes = 0; putBack = null; b.parentElement!.textContent = tx('undone'); return;
    case 'retry': if (!cur.run) { const n = cur.turns.length - 1; void ask(cur, cur.turns[n].ask, n); } return;
    case 'edit': editing = +b.dataset.i!; q('.composer .edit')!.hidden = false; write(cur.turns[editing].ask); return;
    case 'unedit': editing = -1; q('.composer .edit')!.hidden = true; write(''); return;
    case 'copy': void copy(b); return;
    case 'down': q('.talk')!.scrollTo({ top: q('.talk')!.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); return;
    case 'try': write((tx('examples') as string[][])[+b.dataset.i!][1]);
  }
}
async function onSubmit(ev: Event) {
  ev.preventDefault();
  const f = ev.target as HTMLFormElement, kind = f.dataset.form, v = (id: string) => (q<HTMLInputElement>('#' + id)?.value || '').trim();
  if (kind === 'ask') {
    if (cur.run) { cur.run.abort(); return; }
    const text = v('adv-in');
    if (!text || (cur.full && editing < 0)) return;
    const found = identifiers(text);
    if (found.length) { warnNames(text, found); return; }
    if (text.length > MAX_TEXT) { warn('toolong'); return; }
    warn('');
    draft = ''; q<HTMLTextAreaElement>('#adv-in')!.value = ''; grow();
    q('.composer .edit')!.hidden = true;
    // a phone's keyboard would lie over the answer; a computer's goes on from the
    // field, since the button just pressed goes dead when the answer has come
    if (!matchMedia('(pointer: fine)').matches) (document.activeElement as HTMLElement | null)?.blur();
    else q<HTMLTextAreaElement>('#adv-in')!.focus({ preventScroll: true });
    void ask(cur, text, editing < 0 ? undefined : editing);
    return;
  }
  if (kind === 'rename') {
    const id = f.dataset.id!, title = v('adv-ren'), t = list?.find(x => x.id === id);
    if (!title || !t) return;
    const was = t.title, show = (name: string) => {
      const row = list?.find(x => x.id === id), c = open.get(id), h = cur.id === id && q('.bar0 .name');
      if (row) row.title = name;
      if (c) c.title = name;
      if (h) h.textContent = name;
      drawRail();
    };
    const no = (name: string) => { q('#adv-ren')?.remove(); naming = id; badName = name; show(was); rowInSight(); };
    if (identifiers(title).length) { no(title); return; }
    naming = badName = ''; show(title);
    // the new name stands at once, and goes if the server says it is somebody's
    if ((await call({ do: 'rename', id, title })).error === 'names') { if (naming) show(was); else no(title); }
    return;
  }
  const btn = f.querySelector<HTMLButtonElement>('button[type=submit]')!;
  const say = (words: string, wrong = true) => { said = words; bad = wrong; const p = f.querySelector<HTMLElement>('.said') || q('.col .said'); if (p) { p.textContent = words; p.classList.toggle('bad', wrong); if (words) p.scrollIntoView({ block: 'nearest' }); } };
  btn.disabled = true;
  try {
    if (kind === 'email') {
      email = v('adv-email').toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(email)) { say(tx('inBadEmail')); return; }
      const r = await call({ do: 'code', email, lang: S.lang });
      if (r.error) say(r.error === 'email' ? tx('inBadEmail') : errorText(r.error)); else go('code');
    } else if (kind === 'code') {
      const r = await call({ do: 'verify', email, code: v('adv-code') });
      if (r.error) say(r.error === 'code' ? tx('codeBad') : errorText(r.error)); else await enter(r);
    } else if (kind === 'join' || kind === 'account') {
      const r = await call({ do: 'profile', name: v('adv-name'), role: v('adv-role'), work: v('adv-work'), terms: kind === 'account' || q<HTMLInputElement>('#adv-terms')!.checked, v: TERMS });
      if (r.error) say(r.error === 'profile' ? tx('joinBad') : errorText(r.error));
      else if (kind === 'join') await enter(r); else { me = r; say(tx('saved'), false); }
    } else if (kind === 'change') {
      const g = given(f, 'adv-set'), r = g ? await call({ do: 'change', email: f.dataset.e, ...g }) : { error: 'credit' };
      if (r.error) say(r.error === 'credit' ? tx('creditBad', team!.cap) : errorText(r.error)); else { pay = ''; say('', false); showTeam(r); }
    } else if (kind === 'invite') {
      const e = v('adv-invite').toLowerCase(), g = given(f, 'adv-new');
      if (!/^\S+@\S+\.\S+$/.test(e)) { say(tx('inBadEmail')); return; }
      if (!g) { say(tx('creditBad', team!.cap)); return; }
      await invite(e, { admin: false, ...g });
    }
  } finally { btn.disabled = false; }
}
async function invite(e: string, given: object = {}) {
  const r = await call({ do: 'invite', email: e, lang: S.lang, ...given });
  bad = !!r.error || !r.sent;
  if (r.error === 'already') pay = e;
  const box = q<HTMLInputElement>('#adv-invite');
  if (r.sent && box) box.value = '';
  said = r.error ? r.error === 'already' ? tx('already', e) : errorText(r.error) : r.sent ? tx('invited', e) : tx('inviteFail', e);
  showTeam(r.error ? team : { ...team, ...r });
}
function showTeam(r: any) {
  if (!r || r.error) { said = errorText(r?.error); bad = true; } else team = { month: 0, cap: 0, usual: 0, ...r };
  if (page === 'members') redraw();
}
function onInput(ev: Event) {
  const el = ev.target as HTMLInputElement;
  if (el.id === 'adv-find') { find = el.value; drawRail(); return; }
  if (el.id !== 'adv-in') return;
  draft = el.value;
  warn(''); grow(); controls();
}
function onKey(ev: KeyboardEvent) {
  const id = (ev.target as HTMLElement).id;
  if (ev.key === 'Escape' && id === 'adv-ren') { ev.stopPropagation(); naming = badName = ''; drawRail(); return; }
  if (ev.key === 'Escape' && id === 'adv-in' && editing >= 0) { ev.stopPropagation(); q('[data-do=unedit]')!.click(); return; }
  // Enter sends where there is a keyboard with a Shift to start a new line; on a phone it is a new line
  if (id === 'adv-in' && ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && matchMedia('(pointer: fine)').matches) {
    ev.preventDefault();
    if (!cur.run) (ev.target as HTMLTextAreaElement).form!.requestSubmit();
  }
}
/** The answer as it stands on the page: with its tables where they are pasted
    into a document or a mail, and as plain words where they are not. */
async function copy(b: HTMLElement) {
  const t = cur.turns[+b.dataset.i!], html = md(t.text).replace(/href="\//g, `href="${location.origin}/`);
  const text = t.text.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, l, u) => u[0] === '/' ? l : `${l} (${u})`).replace(/\*\*/g, '');
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([html], { type: 'text/html' }), 'text/plain': new Blob([text], { type: 'text/plain' }) })]);
  } catch (e) { try { await navigator.clipboard.writeText(text); } catch (e2) { return; } }
  b.innerHTML = `${ICON.tick}<span class="vh" role="status">${esc(tx('copied'))}</span>`;
  setTimeout(() => { b.innerHTML = ICON.copy; }, 1600);
}
