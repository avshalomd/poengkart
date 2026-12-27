/* Where invitations, sessions, conversations and the month's spending live: a
   Redis database reached over HTTPS (Upstash, which Vercel's marketplace
   connects by setting the two variables read below). Without one, only a
   machine that is not Vercel may use the stand-in, which keeps everything in
   memory: on a server that would forget people, and let the limits start over
   with every new instance. */
export type Arg = string | number;
export interface Store { cmd<T = unknown>(...c: Arg[]): Promise<T>; }

class Upstash implements Store {
  constructor(private url: string, private token: string) {}
  async cmd<T>(...c: Arg[]): Promise<T> {
    const r = await fetch(this.url, { method: 'POST', headers: { authorization: `Bearer ${this.token}`, 'content-type': 'application/json' },
      body: JSON.stringify(c.map(String)), signal: AbortSignal.timeout(6000) });
    const j: any = await r.json().catch(() => ({}));
    if (!r.ok || j.error) throw new Error(`store: ${j.error || r.status}`);
    return j.result as T;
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
        case 'GETDEL': this.m.delete(k); return live?.v ?? null;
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
  const e = process.env, url = e.KV_REST_API_URL || e.UPSTASH_REDIS_REST_URL, token = e.KV_REST_API_TOKEN || e.UPSTASH_REDIS_REST_TOKEN;
  if (url && token) it = new Upstash(url, token);
  else if (!e.VERCEL) it = new Memory();
  return it;
}
export const useStore = (s: Store | null) => { it = s; };

/** Count one more under `key` within a window of `secs`; true while at most `max`. */
export async function under(db: Store, key: string, max: number, secs: number): Promise<boolean> {
  const n = await db.cmd<number>('INCR', key);
  if (n === 1) await db.cmd('EXPIRE', key, secs);
  return n <= max;
}
