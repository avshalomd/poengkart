/* Where invitations, sessions, conversations and the month's spending live: one
   table in a Postgres database (Neon, which Vercel's marketplace connects by
   setting DATABASE_URL), spoken to in the few Redis commands this server needs.
   Without one, only a machine that is not Vercel may use the stand-in, which
   keeps everything in memory: on a server that would forget people, and let the
   limits start over with every new instance. */
import { neon } from '@neondatabase/serverless';

export type Arg = string | number;
export interface Store { cmd<T = unknown>(...c: Arg[]): Promise<T>; }

/** A question to the database: SQL with $1, $2, and rows back. */
export type Sql = (q: string, p?: unknown[]) => Promise<Record<string, any>[]>;
const TABLE = `create table if not exists radgiver (k text not null, f text not null default '', v text not null, exp bigint, primary key (k, f))`;
const INDEX = 'create index if not exists radgiver_exp on radgiver (exp) where exp is not null';

/** One row per key, or per field of a hash (f). Every command is one statement,
    so two requests at once cannot count the same question twice. */
export class Postgres implements Store {
  constructor(private sql: Sql, private now: () => number = Date.now) {}
  private async run(q: string, p: unknown[]) {
    try { return await this.sql(q, p); } catch (e: any) {
      if (e?.code !== '42P01') throw e;
      // the first question ever: the table is not there yet. Two may meet here, and one of them loses
      for (const t of [TABLE, INDEX]) await this.sql(t).catch(x => { if (!['23505', '42P07'].includes(x?.code)) throw x; });
      return this.sql(q, p);
    }
  }
  async cmd<T>(op: Arg, key: Arg, ...a: Arg[]): Promise<T> {
    const k = String(key), now = this.now(), live = '(exp is null or exp > $2)', s = a.map(String);
    const out = async (): Promise<unknown> => {
      switch (op) {
        case 'GET': return (await this.run(`select v from radgiver where k = $1 and f = '' and ${live}`, [k, now]))[0]?.v ?? null;
        case 'MGET': {
          const keys = [k, ...s], got = new Map((await this.run(`select k, v from radgiver where k = any($1::text[]) and f = '' and ${live}`, [keys, now])).map(r => [r.k, r.v]));
          return keys.map(x => got.get(x) ?? null);
        }
        // Postgres forgets nothing by itself: what has run out is deleted whenever something is saved
        case 'SET': await this.run(`with gone as (delete from radgiver where exp <= $2 and k <> $1)
          insert into radgiver (k, v, exp) values ($1, $3, $4::bigint) on conflict (k, f) do update set v = excluded.v, exp = excluded.exp`,
          [k, now, s[0], a[1] === 'EX' ? now + Number(a[2]) * 1000 : null]); return 'OK';
        case 'DEL': return (await this.run('delete from radgiver where k = $1 returning 1 as n', [k])).length ? 1 : 0;
        case 'INCR': case 'INCRBYFLOAT': {
          const v = (await this.run(`insert into radgiver as r (k, v) values ($1, $3::numeric::text) on conflict (k, f) do update set
            v = case when r.exp <= $2 then excluded.v else (r.v::numeric + excluded.v::numeric)::text end,
            exp = case when r.exp <= $2 then null else r.exp end returning v`, [k, now, op === 'INCR' ? '1' : s[0]]))[0].v;
          return op === 'INCR' ? Number(v) : v;
        }
        case 'EXPIRE': return (await this.run(`update radgiver set exp = $3::bigint where k = $1 and ${live} returning 1 as n`, [k, now, now + Number(a[0]) * 1000])).length ? 1 : 0;
        case 'HGET': return (await this.run(`select v from radgiver where k = $1 and f = $3 and ${live}`, [k, now, s[0]]))[0]?.v ?? null;
        case 'HSET': await this.run('insert into radgiver (k, f, v) values ($1, $2, $3) on conflict (k, f) do update set v = excluded.v', [k, s[0], s[1]]); return 1;
        case 'HDEL': return (await this.run('delete from radgiver where k = $1 and f = $2 returning 1 as n', [k, s[0]])).length;
        case 'HGETALL': return (await this.run(`select f, v from radgiver where k = $1 and ${live}`, [k, now])).flatMap(r => [r.f, r.v]);
      }
      throw new Error(`store: ${op} is not supported`);
    };
    return await out() as T;
  }
}

/** The few Redis commands this server uses, in memory. */
export class Memory implements Store {
  private m = new Map<string, { v: any; exp?: number }>();
  constructor(private now: () => number = Date.now) {}
  async cmd<T>(op: Arg, key: Arg, ...a: Arg[]): Promise<T> {
    const k = String(key), e = this.m.get(k), live = e && (!e.exp || e.exp > this.now()) ? e : undefined;
    if (!live) this.m.delete(k);
    const hash = () => { const h = live || { v: {} }; this.m.set(k, h); return h.v as Record<string, string>; };
    const out = (): unknown => {
      switch (op) {
        case 'GET': return live?.v ?? null;
        case 'MGET': return [k, ...a.map(String)].map(x => { const e2 = this.m.get(x); return e2 && (!e2.exp || e2.exp > this.now()) ? e2.v : null; });
        case 'SET': this.m.set(k, { v: String(a[0]), exp: a[1] === 'EX' ? this.now() + Number(a[2]) * 1000 : undefined }); return 'OK';
        case 'DEL': this.m.delete(k); return live ? 1 : 0;
        case 'INCRBYFLOAT': case 'INCR': { const v = Number(live?.v || 0) + (op === 'INCR' ? 1 : Number(a[0])); this.m.set(k, { ...live, v: String(v) }); return op === 'INCR' ? v : String(v); }
        case 'EXPIRE': if (live) live.exp = this.now() + Number(a[0]) * 1000; return live ? 1 : 0;
        case 'HGET': return live?.v[String(a[0])] ?? null;
        case 'HSET': hash()[String(a[0])] = String(a[1]); return 1;
        case 'HDEL': { const had = live && String(a[0]) in live.v; if (had) delete live!.v[String(a[0])]; return had ? 1 : 0; }
        case 'HGETALL': return Object.entries(live?.v || {}).flat();
      }
      throw new Error(`store: ${op} is not supported in memory`);
    };
    return out() as T;
  }
}

let it: Store | null = null;
/** The store, or null where none is set up. */
export function store(): Store | null {
  if (it) return it;
  const url = process.env.DATABASE_URL;
  if (url) { const db = neon(url); it = new Postgres((q, p) => db.query(q, p as any[], { fetchOptions: { signal: AbortSignal.timeout(8000) } })); }
  else if (!process.env.VERCEL) it = new Memory();
  return it;
}
export const useStore = (s: Store | null) => { it = s; };

/** Count one more under `key` within a window of `secs`; true while at most `max`. */
export async function under(db: Store, key: string, max: number, secs: number): Promise<boolean> {
  const n = await db.cmd<number>('INCR', key);
  if (n === 1) await db.cmd('EXPIRE', key, secs);
  return n <= max;
}
