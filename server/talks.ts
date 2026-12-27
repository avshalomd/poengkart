/* The saved conversations: one list per person, and each conversation under
   its own key, zipped (tables and tool results shrink to about a fifth).
   They belong to the account: they follow it to another machine, and go with
   it when it is deleted. One that nobody has written in for a year goes by
   itself, which is the length of an admission round.

   `turns` is what the page draws. `history` is what the model has said and
   read, exactly as the API returned it, and never leaves the server: the API
   checks that nothing earlier in it has been changed. */
import type { BetaMessageParam } from '@anthropic-ai/sdk/resources/beta';
import { gunzipSync, gzipSync } from 'node:zlib';
import type { TalkInfo, Turn } from '../web/src/advisor-shared.ts';
import type { Store } from './store.ts';

export interface Talk { turns: (Turn & { /** where in history the turn begins */ at: number })[]; history: BetaMessageParam[]; full?: boolean }

const YEAR = 365 * 86_400;
const list = (email: string) => `pk:talks:${email}`, one = (email: string, id: string) => `pk:talk:${email}:${id}`;
export const isTalkId = (id: unknown): id is string => typeof id === 'string' && /^[\w-]{8,40}$/.test(id);

export async function talks(db: Store, email: string): Promise<TalkInfo[]> {
  const flat = await db.cmd<string[]>('HGETALL', list(email)), oldest = new Date(Date.now() - YEAR * 1000).toISOString();
  const all = flat.filter((_, i) => i % 2).map(v => JSON.parse(v) as TalkInfo);
  await Promise.all(all.filter(t => t.at < oldest).map(t => db.cmd('HDEL', list(email), t.id)));
  return all.filter(t => t.at >= oldest).sort((a, b) => b.at.localeCompare(a.at));
}
export async function info(db: Store, email: string, id: string): Promise<TalkInfo | null> {
  const raw = await db.cmd<string | null>('HGET', list(email), id);
  return raw ? JSON.parse(raw) : null;
}
export const saveInfo = (db: Store, email: string, t: TalkInfo) => db.cmd('HSET', list(email), t.id, JSON.stringify(t));
export async function readTalk(db: Store, email: string, id: string): Promise<Talk | null> {
  const raw = await db.cmd<string | null>('GET', one(email, id));
  return raw ? JSON.parse(gunzipSync(Buffer.from(raw, 'base64')).toString('utf8')) : null;
}
export const saveTalk = (db: Store, email: string, id: string, t: Talk) =>
  db.cmd('SET', one(email, id), gzipSync(JSON.stringify(t)).toString('base64'), 'EX', YEAR);
export async function dropTalk(db: Store, email: string, id: string) {
  await db.cmd('HDEL', list(email), id);
  await db.cmd('DEL', one(email, id));
}
export async function dropTalks(db: Store, email: string) {
  const flat = await db.cmd<string[]>('HGETALL', list(email));
  await Promise.all(flat.filter((_, i) => i % 2 === 0).map(id => db.cmd('DEL', one(email, id))));
  await db.cmd('DEL', list(email));
}
