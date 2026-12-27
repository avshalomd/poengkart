/* POST /api/radgiver: everything the rådgiver view asks of a server, one
   function with the request's `do` saying what. Only signed-in members reach
   the model, and three ceilings hold whatever happens: questions per person
   and ten minutes, each person's monthly credit, and dollars per month for
   everybody. A text that shows who a pupil is goes no further than privacy.ts:
   it is neither saved nor answered. */
import { randomUUID } from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { firstWords, MAX_TEXT, take, TERMS } from '../web/src/advisor-shared.ts';
import {
  agreed, cookieOf, Email, invite, inviteOwners, isAdmin, isOwner, mayManage, member, type Member, members, Profile, requestCode, revoke, save, setCookie, signedIn, signOut, touch, verify,
} from './access.ts';
import { ask, newClient, titleOf } from './chat.ts';
import { findIdentity } from './privacy.ts';
import { Context } from './prompt.ts';
import { dropKey, keyInfo, makeKey, review } from './review.ts';
import { type Store, store, under } from './store.ts';
import { dropTalk, dropTalks, info, isTalkId, readTalk, saveInfo, saveTalk, type Talk, talks } from './talks.ts';

const MAX_BODY = 100_000;
const PER_10_MIN = 25;
const cap = (name: string, usd: number) => { const v = Number(process.env[name]); return Number.isFinite(v) && v > 0 ? v : usd; };
export const MONTH_USD = () => cap('RADGIVER_MONTH_USD', 50);
/** What one person may use in a month, unless an admin has set another sum. */
export const CREDIT_USD = () => cap('RADGIVER_CREDIT_USD', 5);

const month = () => new Date().toISOString().slice(0, 7);
const mine = (email: string) => `pk:usd:${month()}:${email}`, all = () => `pk:usd:${month()}`;
const creditOf = (m: Member) => m.credit ?? CREDIT_USD();
const json = (status: number, body: unknown, cookie?: string) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...(cookie ? { 'set-cookie': cookie } : {}) } });
const Lang = z.enum(['no', 'en']).catch('no');

async function me(db: Store, m: Member) {
  const spent = Number(await db.cmd('GET', mine(m.email)) || 0), credit = creditOf(m);
  return { in: true, email: m.email, name: m.name, role: m.role, work: m.work, joined: agreed(m), admin: isAdmin(m), owner: isOwner(m.email),
    /** the share of the month's credit that is used */ used: credit > 0 ? Math.min(1, +(spent / credit).toFixed(4)) : 1 };
}
/** A sum a person can be given, or null. */
const sum = (v: unknown) => { const n = Number(v); return v != null && v !== '' && n >= 0 && n <= MONTH_USD() ? +n.toFixed(2) : null; };
/** An admin's list: who, how much this month, out of what, and whom they can change. */
async function team(db: Store, m: Member) {
  const who = await members(db), spent = who.length ? await db.cmd<(string | null)[]>('MGET', ...who.map(m => mine(m.email)) as [string]) : [];
  return { ...(isOwner(m.email) ? { key: await keyInfo(db) } : {}), members: who.map((x, i) => ({ ...x, credit: creditOf(x), mon: Number(spent[i] || 0), admin: isAdmin(x), owner: isOwner(x.email), can: mayManage(m, x) })),
    month: Number(await db.cmd('GET', all()) || 0), cap: MONTH_USD(), usual: CREDIT_USD() };
}

/** Another site's page may not post here with the reader's cookie. */
function sameSite(req: Request): boolean {
  const o = req.headers.get('origin');
  if (!o) return req.headers.get('sec-fetch-site') !== 'cross-site';
  try { return new URL(o).host === (req.headers.get('x-forwarded-host') || req.headers.get('host') || new URL(req.url).host); } catch { return false; }
}

export async function handle(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json(405, { error: 'POST only' });
  if (!sameSite(req) || !/^application\/json/.test(req.headers.get('content-type') || '')) return json(403, { error: 'origin' });
  const db = store();
  if (!db) return json(503, { error: 'setup' });
  let b: any;
  try {
    const txt = await req.text();
    if (txt.length > MAX_BODY) return json(413, { error: 'full' });
    b = JSON.parse(txt);
    if (!b || typeof b !== 'object') throw 0;
  } catch { return json(400, { error: 'bad' }); }
  try { return await route(req, db, b); } catch (e) {
    console.error('[radgiver]', String(b.do).slice(0, 20), (e as Error).message);
    return json(500, { error: 'error' });
  }
}

async function route(req: Request, db: Store, b: any): Promise<Response> {
  const token = cookieOf(req);
  if (b.do === 'code' || b.do === 'verify') {
    const email = Email.safeParse(b.email);
    if (!email.success) return json(400, { error: 'email' });
    if (b.do === 'code') {
      // the same words after the same time, whether or not the address is invited
      const ip = (req.headers.get('x-forwarded-for') || 'local').split(',')[0].trim();
      const pause = process.env.VERCEL ? 1500 : 0;
      await Promise.all([requestCode(db, email.data, Lang.parse(b.lang), ip).catch(e => console.error('[radgiver] code', (e as Error).message)), new Promise(r => setTimeout(r, pause))]);
      return json(200, { ok: true });
    }
    const t = await verify(db, email.data, String(b.code || '').slice(0, 12));
    if (!t) return json(403, { error: 'code' });
    return json(200, await me(db, (await signedIn(db, t))!), setCookie(t, req.url));
  }

  // after the first deployment; it only ever writes to the owners, and once
  if (b.do === 'start') return json(200, await inviteOwners(db, new URL(req.headers.get('origin') || req.url).origin));

  // reading conversations to improve the answers: a key, not a session
  if (b.do === 'review') {
    if (!await under(db, `pk:review:${Math.floor(Date.now() / 60_000)}`, 120, 120)) return json(429, { error: 'rate' });
    const r = await review(db, req.headers.get('authorization'), b);
    return r ? json('error' in r ? 404 : 200, r) : json(401, { error: 'key' });
  }

  const m = await signedIn(db, token);
  if (b.do === 'me') return m ? json(200, await me(db, m)) : json(200, { in: false }, token ? setCookie(null, req.url) : undefined);
  if (b.do === 'out') { await signOut(db, token); return json(200, { in: false }, setCookie(null, req.url)); }
  if (!m) return json(401, { error: 'out' }, setCookie(null, req.url));

  switch (b.do) {
    case 'profile': {
      const p = Profile.safeParse(b);
      if (!p.success) return json(400, { error: 'profile' });
      const { terms: _, v, ...who } = p.data;
      const now = { ...m, ...who, joined: m.joined || new Date().toISOString(), terms: v === TERMS ? v : m.terms };
      await save(db, now);
      return json(200, await me(db, now));
    }
    // the reader's own record, gone; an owner's comes back by itself
    case 'forget': await revoke(db, m.email); await signOut(db, token); return json(200, { in: false }, setCookie(null, req.url));
    case 'chat': return agreed(m) ? chat(db, m, b) : json(403, { error: 'profile' });
    case 'talks': return json(200, { talks: await talks(db, m.email) });
    case 'open': {
      const t = isTalkId(b.id) ? await Promise.all([info(db, m.email, b.id), readTalk(db, m.email, b.id)]) : [null, null];
      if (!t[0] || !t[1]) return json(404, { error: 'gone' });
      return json(200, { ...t[0], turns: t[1].turns.map(({ at: _, ...x }) => x), full: !!t[1].full });
    }
    case 'rename': {
      const t = isTalkId(b.id) ? await info(db, m.email, b.id) : null, title = String(b.title || '').replace(/\s+/g, ' ').trim().slice(0, 80);
      if (!t) return json(404, { error: 'gone' });
      if (!title) return json(400, { error: 'bad' });
      const g = await guard(db, m, title);
      if (g.stop) return g.stop;
      await bill(db, m, g.usd);
      await saveInfo(db, m.email, { ...t, title });
      return json(200, { talks: await talks(db, m.email) });
    }
    case 'drop': if (isTalkId(b.id)) await dropTalk(db, m.email, b.id); return json(200, { talks: await talks(db, m.email) });
    case 'dropall': await dropTalks(db, m.email); return json(200, { talks: [] });
  }

  if (!isAdmin(m)) return json(403, { error: 'admin' });
  if (b.do === 'members') return json(200, await team(db, m));
  if (b.do === 'key') {
    if (!isOwner(m.email)) return json(403, { error: 'admin' });
    const secret = b.drop === true ? (await dropKey(db), undefined) : await makeKey(db);
    return json(200, { ...await team(db, m), secret });
  }
  const email = Email.safeParse(b.email);
  if (!email.success) return json(400, { error: 'email' });
  const target = await member(db, email.data), admin = b.admin === true;
  if (target && !mayManage(m, target)) return json(403, { error: 'admin' });
  switch (b.do) {
    // with a role and a credit it is a new person; without them the mail is sent again
    case 'invite': {
      const fresh = b.admin != null || b.usd != null, usd = b.usd == null ? CREDIT_USD() : sum(b.usd);
      if (fresh && target) return json(409, { error: 'already' });
      if (usd == null) return json(400, { error: 'credit' });
      if (!mayManage(m, { email: email.data, admin })) return json(403, { error: 'admin' });
      const r = await invite(db, email.data, Lang.parse(b.lang), new URL(req.headers.get('origin') || req.url).origin, { admin, credit: usd, by: m.email });
      return json(200, { sent: r.sent, ...await team(db, m) });
    }
    case 'revoke':
      if (isOwner(email.data)) return json(403, { error: 'admin' });
      await revoke(db, email.data);
      return json(200, await team(db, m));
    case 'change': {
      const usd = sum(b.usd);
      if (usd == null) return json(400, { error: 'credit' });
      if (!mayManage(m, { email: email.data, admin })) return json(403, { error: 'admin' });
      await touch(db, email.data, x => { x.credit = usd; if (b.admin != null) x.admin = admin; });
      return json(200, await team(db, m));
    }
  }
  return json(400, { error: 'bad' });
}

async function bill(db: Store, m: Member, usd: number) {
  if (usd) for (const [key, ttl] of [[mine(m.email), 40], [all(), 100]] as const) { await db.cmd('INCRBYFLOAT', key, usd.toFixed(6)); await db.cmd('EXPIRE', key, ttl * 86_400); }
}
/** What the check cost, or the answer to send in place of going on. */
async function guard(db: Store, m: Member, text: string): Promise<{ usd: number; stop?: Response }> {
  let usd = 0, found: string[];
  try { found = await findIdentity(text, client(), x => { usd += x; }); } catch (e) {
    console.error('[radgiver] privacy', (e as Error).name);
    return { usd, stop: json(503, { error: e instanceof Anthropic.AuthenticationError ? 'setup' : 'busy' }) };
  }
  if (!found.length) return { usd };
  await bill(db, m, usd);
  return { usd, stop: json(400, { error: 'names', found }) };
}

async function chat(db: Store, m: Member, b: any): Promise<Response> {
  const text = typeof b.text === 'string' ? b.text.trim() : '';
  if (!text || text.length > MAX_TEXT || (b.id != null && !isTalkId(b.id))) return json(400, { error: 'bad' });
  if (!process.env.ANTHROPIC_API_KEY) return json(503, { error: 'setup' });
  if (!await under(db, `pk:asks:${m.email}`, PER_10_MIN, 600)) return json(429, { error: 'rate' });
  const [own, sofar] = await db.cmd<(string | null)[]>('MGET', mine(m.email), all());
  if (Number(sofar || 0) >= MONTH_USD()) return json(429, { error: 'month' });
  if (Number(own || 0) >= creditOf(m)) return json(429, { error: 'credit' });

  const [was, kept] = b.id ? await Promise.all([info(db, m.email, b.id), readTalk(db, m.email, b.id)]) : [null, null];
  if (b.id && (!was || !kept)) return json(404, { error: 'gone' });
  const talk: Talk = kept || { turns: [], history: [] };
  // a question that is changed or asked again takes the place of the old one, and what came after it goes
  const from = Number.isInteger(b.from) && b.from >= 0 && b.from < talk.turns.length ? b.from as number : talk.turns.length;
  if (from < talk.turns.length) { talk.history = talk.history.slice(0, talk.turns[from].at); talk.turns = talk.turns.slice(0, from); talk.full = false; }
  if (talk.full) return json(400, { error: 'full' });
  const checked = await guard(db, m, text);
  if (checked.stop) return checked.stop;
  const turn: Talk['turns'][number] = { ask: text, text: '', steps: [], at: talk.history.length };
  talk.turns.push(turn);
  const now = () => new Date().toISOString();
  const head = { id: was?.id || randomUUID(), title: was?.title || firstWords(text), q: was && from ? was.q : text.slice(0, 200), at: now() };
  // kept before the answer comes: a tab that is closed meanwhile loses the answer, not the question
  await Promise.all([saveTalk(db, m.email, head.id, talk), saveInfo(db, m.email, head)]);

  const stop = new AbortController(), c0 = client();
  let usd = checked.usd;
  const spent = (x: number) => { usd += x; };
  const events = ask({ history: talk.history, text, context: Context.parse(b.context ?? {}), signal: stop.signal, client: c0, spent });
  const enc = new TextEncoder();
  const settle = async () => {
    try {
      if (!turn.done && !turn.error) turn.error = 'stopped';
      // renamed or deleted while the answer came: that stands
      const on = await info(db, m.email, head.id);
      if (on) await Promise.all([saveTalk(db, m.email, head.id, talk), saveInfo(db, m.email, { ...on, at: now() })]);
      await bill(db, m, usd);
      await touch(db, m.email, x => { x.seen = now(); x.usd = +((x.usd || 0) + usd).toFixed(4); x.asked = (x.asked || 0) + 1; });
    } catch (e) { console.error('[radgiver] save', (e as Error).message); }
  };
  const body = new ReadableStream<Uint8Array>({
    async start(c) {
      let open = true;
      const put = (o: unknown) => { if (open) try { c.enqueue(enc.encode(JSON.stringify(o) + '\n')); } catch { open = false; stop.abort(); } };
      stop.signal.addEventListener('abort', () => { open = false; });
      put({ t: 'talk', id: head.id, title: head.title });
      const naming = was ? null : titleOf(text, c0, spent, stop.signal).then(async title => {
        const on = await info(db, m.email, head.id);
        if (on && on.title === head.title) { await saveInfo(db, m.email, { ...on, title }); put({ t: 'title', d: title }); }
      }).catch(e => console.error('[radgiver] title', (e as Error).message));
      for await (const e of events) {
        take(turn, e);
        if (e.t === 'done') { talk.history.push(...e.append); talk.full = e.full; put({ t: 'done', full: e.full }); } else put(e);
      }
      await naming;
      await settle();      // before the stream ends: afterwards the function may be frozen
      const credit = creditOf(m);
      put({ t: 'used', d: credit > 0 ? Math.min(1, +((Number(own || 0) + usd) / credit).toFixed(4)) : 1 });
      if (open) c.close();
    },
    cancel() { stop.abort(); },
  });
  return new Response(body, { headers: { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' } });
}

let client = newClient;
/** Tests talk to a stand-in for the API. */
export const useClient = (f: typeof newClient) => { client = f; };

export default { fetch: handle };
