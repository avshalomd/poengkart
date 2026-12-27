/* Reading conversations to find faults and judge answers, with a key an owner
   makes under «Invitasjoner». The key opens this and nothing else: it cannot
   sign in, change or delete. It is shown once, and only its hash is kept; a new
   one or a press on «Slett nøkkelen» ends the old at the next request.

   A conversation comes without the person's name and address: they are a short
   code and a role. Only those who have accepted the terms that say so are here,
   and the owners, who asked for this. */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { agreed, isOwner, type Member, members } from './access.ts';
import type { Store } from './store.ts';
import { info, isTalkId, readTalk, talks } from './talks.ts';

const KEY = 'pk:review';
interface Kept { hash: string; made: string; used?: string; n?: number }
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const kept = async (db: Store): Promise<Kept | null> => { const raw = await db.cmd<string | null>('GET', KEY); return raw ? JSON.parse(raw) : null; };

/** When the key was made and last used, for the owners' page. */
export async function keyInfo(db: Store) { const k = await kept(db); return k && { made: k.made, used: k.used, n: k.n || 0 }; }
export async function makeKey(db: Store): Promise<string> {
  const key = `pkr_${randomBytes(32).toString('base64url')}`;
  await db.cmd('SET', KEY, JSON.stringify({ hash: sha(key), made: new Date().toISOString() } satisfies Kept));
  return key;
}
export const dropKey = (db: Store) => db.cmd('DEL', KEY);

/** Salted with the key's hash, so that a code cannot be matched to an address one guesses. */
const codeOf = (m: Member, k: Kept) => sha(`${k.hash}:${m.email}`).slice(0, 8);
/** What the key's holder asked for, or null for a wrong key. Without an id: the
    list, newest first. With `who` and `id`: one conversation, with all that the
    model read and said. */
export async function review(db: Store, auth: string | null, b: any): Promise<object | null> {
  const key = /^(?:Bearer\s+)?(pkr_[\w-]{43})$/.exec((auth || '').trim())?.[1], k = key ? await kept(db) : null;
  if (!key || !k || !timingSafeEqual(Buffer.from(k.hash, 'hex'), Buffer.from(sha(key), 'hex'))) return null;
  await db.cmd('SET', KEY, JSON.stringify({ ...k, used: new Date().toISOString(), n: (k.n || 0) + 1 }));
  const open = (await members(db)).filter(m => agreed(m) || (isOwner(m.email) && m.joined));
  if (b.id == null) {
    const all = await Promise.all(open.map(async m => (await talks(db, m.email)).map(t => ({ who: codeOf(m, k), role: m.role, owner: isOwner(m.email) || undefined, ...t }))));
    return { talks: all.flat().sort((x, y) => y.at.localeCompare(x.at)).slice(0, 500) };
  }
  const m = open.find(x => codeOf(x, k) === b.who);
  if (!m || !isTalkId(b.id)) return { error: 'gone' };
  const [head, talk] = await Promise.all([info(db, m.email, b.id), readTalk(db, m.email, b.id)]);
  return head && talk ? { who: b.who, role: m.role, ...head, ...talk } : { error: 'gone' };
}
