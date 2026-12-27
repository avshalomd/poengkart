/* POST /api/radgiver: everything the rådgiver view asks of a server, one
   function with the request's `do` saying what. Only signed-in members reach
   the model, and three ceilings hold whatever happens: questions per person
   and ten minutes, dollars per person and day, and dollars per month for
   everybody. */
import { z } from 'zod';
import { hasIdNumber, MAX_TEXT } from '../web/src/advisor-shared.ts';
import {
  cookieOf, Email, invite, isAdmin, type Member, members, Profile, requestCode, revoke, save, setCookie, signedIn, signOut, touch, verify,
} from './access.ts';
import { ask, newClient, readHistory } from './chat.ts';
import { Context } from './prompt.ts';
import { type Store, store, under } from './store.ts';

const MAX_BODY = 3_000_000;    // Vercel stops at 4.5 MB
const PER_10_MIN = 25;
const cap = (name: string, usd: number) => { const v = Number(process.env[name]); return Number.isFinite(v) && v > 0 ? v : usd; };
export const MONTH_USD = () => cap('RADGIVER_MONTH_USD', 50);
export const DAY_USD = () => cap('RADGIVER_DAY_USD', 1);

const day = () => new Date().toISOString().slice(0, 10), month = () => day().slice(0, 7);
const json = (status: number, body: unknown, cookie?: string) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...(cookie ? { 'set-cookie': cookie } : {}) } });
const Lang = z.enum(['no', 'en']).catch('no');

const me = (m: Member) => ({ in: true, email: m.email, name: m.name, role: m.role, work: m.work, joined: !!m.joined, admin: isAdmin(m.email) });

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
    return json(200, me((await signedIn(db, t))!), setCookie(t, req.url));
  }

  const m = await signedIn(db, token);
  if (b.do === 'me') return m ? json(200, me(m)) : json(200, { in: false }, token ? setCookie(null, req.url) : undefined);
  if (b.do === 'out') { await signOut(db, token); return json(200, { in: false }, setCookie(null, req.url)); }
  if (!m) return json(401, { error: 'out' }, setCookie(null, req.url));

  switch (b.do) {
    case 'profile': {
      const p = Profile.safeParse(b);
      if (!p.success) return json(400, { error: 'profile' });
      const { terms: _, ...who } = p.data;
      const now = { ...m, ...who, joined: m.joined || new Date().toISOString() };
      await save(db, now);
      return json(200, me(now));
    }
    // the reader's own record, gone; an admin's comes back by itself
    case 'forget': await revoke(db, m.email); await signOut(db, token); return json(200, { in: false }, setCookie(null, req.url));
    case 'chat': return m.joined ? chat(req, db, m, b) : json(403, { error: 'profile' });
  }

  if (!isAdmin(m.email)) return json(403, { error: 'admin' });
  switch (b.do) {
    case 'members': return json(200, { members: await members(db), month: Number(await db.cmd('GET', `pk:usd:${month()}`) || 0), cap: MONTH_USD() });
    case 'invite': {
      const email = Email.safeParse(b.email);
      if (!email.success) return json(400, { error: 'email' });
      const r = await invite(db, email.data, Lang.parse(b.lang), new URL(req.headers.get('origin') || req.url).origin);
      return json(200, { sent: r.sent, members: await members(db) });
    }
    case 'revoke': {
      const email = Email.safeParse(b.email);
      if (email.success) await revoke(db, email.data);
      return json(200, { members: await members(db) });
    }
  }
  return json(400, { error: 'bad' });
}

async function chat(req: Request, db: Store, m: Member, b: any): Promise<Response> {
  const text = typeof b.text === 'string' ? b.text.trim() : '', history = readHistory(b.history ?? []);
  if (!text || text.length > MAX_TEXT || !history) return json(400, { error: 'bad' });
  if (hasIdNumber(text)) return json(400, { error: 'idnumber' });
  if (!process.env.ANTHROPIC_API_KEY) return json(503, { error: 'setup' });
  const mine = `pk:usd:${day()}:${m.email}`, all = `pk:usd:${month()}`;
  if (!await under(db, `pk:asks:${m.email}`, PER_10_MIN, 600)) return json(429, { error: 'rate' });
  const [today, sofar] = await Promise.all([db.cmd<string>('GET', mine), db.cmd<string>('GET', all)]);
  if (Number(sofar || 0) >= MONTH_USD()) return json(429, { error: 'month' });
  if (Number(today || 0) >= DAY_USD()) return json(429, { error: 'day' });

  const stop = new AbortController();
  let usd = 0;
  const events = ask({ history, text, context: Context.parse(b.context ?? {}), signal: stop.signal, client: client(), spent: x => { usd += x; } });
  const enc = new TextEncoder();
  const settle = async () => {
    try {
      await db.cmd('INCRBYFLOAT', mine, usd.toFixed(6)); await db.cmd('EXPIRE', mine, 2 * 86_400);
      await db.cmd('INCRBYFLOAT', all, usd.toFixed(6)); await db.cmd('EXPIRE', all, 100 * 86_400);
      await touch(db, m.email, x => { x.seen = new Date().toISOString(); x.usd = +((x.usd || 0) + usd).toFixed(4); x.asked = (x.asked || 0) + 1; });
    } catch (e) { console.error('[radgiver] usage', (e as Error).message); }
  };
  const body = new ReadableStream<Uint8Array>({
    async start(c) {
      let open = true;
      const put = (o: unknown) => { if (open) try { c.enqueue(enc.encode(JSON.stringify(o) + '\n')); } catch { open = false; stop.abort(); } };
      stop.signal.addEventListener('abort', () => { open = false; });
      for await (const e of events) put(e);
      await settle();      // before the stream ends: afterwards the function may be frozen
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
