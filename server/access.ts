/* Who may use the rådgiver view. An admin invites an address; only that
   address can sign in, and it proves itself with a six-digit code sent to it.
   There are no passwords. What is kept about a person is one record (address,
   name, role, workplace, when they were invited and last here, what their
   questions have cost, and their monthly credit) and their conversations
   (talks.ts).

   A request for a code answers the same whether or not the address is
   invited, so the form cannot be used to find out who is.

   An admin is a user who can also invite others and set their credit. The
   owners are the addresses in the environment: always admins, whatever the
   record says, and the only ones who can make another person an admin or
   change what an admin has. */
import { createHash, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { z } from 'zod';
import { TERMS } from '../web/src/advisor-shared.ts';
import { codeMail, inviteMail, type Lang, type Mail, send } from './mail.ts';
import { type Store, under } from './store.ts';
import { dropTalks } from './talks.ts';

export const ROLES = ['radgiver', 'rektor', 'leder', 'kommune', 'fylke', 'annet'] as const;
export interface Member {
  email: string; lang: Lang; invited: string;
  name?: string; role?: typeof ROLES[number]; work?: string;
  /** when they registered and accepted the terms */
  joined?: string;
  /** which terms they accepted last (TERMS) */
  terms?: string;
  seen?: string; usd?: number; asked?: number;
  /** dollars a month, where an admin has set a sum */
  credit?: number;
  admin?: boolean;
  /** the admin who invited them */
  by?: string;
}

const DAY = 86_400, SESSION = 30 * DAY, CODE_TTL = 600, TRIES = 5;
const MEMBERS = 'pk:members';
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
export const Email = z.string().trim().toLowerCase().max(254).pipe(z.email());

export const owners = () => (process.env.RADGIVER_ADMINS || process.env.FEEDBACK_TO || '').split(/[,;\s]+/).map(s => s.toLowerCase()).filter(Boolean);
export const isOwner = (email: string) => owners().includes(email);
export const isAdmin = (m: Pick<Member, 'email' | 'admin'>) => !!m.admin || isOwner(m.email);
/** Registered, and has accepted the terms as they stand now. */
export const agreed = (m: Member) => !!m.joined && m.terms === TERMS;
/** May this admin invite, change or remove a person with (or without) an admin's rights? */
export const mayManage = (who: Member, target: Pick<Member, 'email' | 'admin'>) => isAdmin(who) && (isOwner(who.email) || !isAdmin(target));

export async function member(db: Store, email: string): Promise<Member | null> {
  const raw = await db.cmd<string | null>('HGET', MEMBERS, email);
  if (raw) return JSON.parse(raw);
  return isOwner(email) ? { email, lang: 'no', invited: new Date().toISOString() } : null;
}
export const save = (db: Store, m: Member) => db.cmd('HSET', MEMBERS, m.email, JSON.stringify(m));
/** Change a member's record, if they are still a member. */
export async function touch(db: Store, email: string, f: (m: Member) => void) {
  const m = await member(db, email);
  if (m) { f(m); await save(db, m); }
}
export async function members(db: Store): Promise<Member[]> {
  const flat = await db.cmd<string[]>('HGETALL', MEMBERS);
  return flat.filter((_, i) => i % 2).map(v => JSON.parse(v) as Member).sort((a, b) => b.invited.localeCompare(a.invited));
}

type Sender = (to: string, m: Mail) => Promise<boolean>;

/** Invite an address (again, if it is already invited: the mail is sent anew). */
export async function invite(db: Store, email: string, lang: Lang, origin: string, first: Pick<Member, 'admin' | 'credit' | 'by'> = {}, mail: Sender = send) {
  const m = await member(db, email) || { email, lang, invited: new Date().toISOString(), ...first };
  m.lang = lang;
  await save(db, m);
  return { member: m, sent: await mail(email, inviteMail(lang, email, origin, isAdmin(m))) };
}
/** The first invitation of all: to each owner who has never been here, once.
    Nobody is signed in yet to send it. */
export async function inviteOwners(db: Store, origin: string, mail: Sender = send) {
  let sent = 0, failed = 0;
  for (const email of owners()) {
    if (await db.cmd('HGET', MEMBERS, email) || !await under(db, `pk:start:${email}`, 3, 3600)) continue;
    if ((await invite(db, email, 'no', origin, {}, mail)).sent) sent++; else { failed++; await db.cmd('HDEL', MEMBERS, email); }
  }
  return { sent, failed };
}
/** Take the access away and forget the person. A running session dies with
    the record, since every request looks it up. */
export async function revoke(db: Store, email: string) {
  await db.cmd('HDEL', MEMBERS, email);
  await db.cmd('DEL', `pk:code:${email}`);
  await dropTalks(db, email);
}

export async function requestCode(db: Store, email: string, lang: Lang, ip: string, mail: Sender = send): Promise<void> {
  if (!await under(db, `pk:ip:${sha(ip).slice(0, 24)}`, 30, 3600)) return;
  if (!await member(db, email)) return;
  if (!await under(db, `pk:sent:${email}`, 6, 3600)) return;
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0'), salt = randomBytes(12).toString('hex');
  await db.cmd('SET', `pk:code:${email}`, `${salt}:${sha(salt + email + code)}`, 'EX', CODE_TTL);
  await db.cmd('DEL', `pk:tries:${email}`);
  await mail(email, codeMail(lang, code));
}

/** Trade a right code for a session token; null for a wrong or spent one. */
export async function verify(db: Store, email: string, code: string): Promise<string | null> {
  const key = `pk:code:${email}`, kept = await db.cmd<string | null>('GET', key);
  if (!kept) return null;
  if (!await under(db, `pk:tries:${email}`, TRIES, CODE_TTL)) { await db.cmd('DEL', key); return null; }
  const [salt, hash] = kept.split(':');
  if (!timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(sha(salt + email + code.replace(/\s/g, '')), 'hex'))) return null;
  // the code is spent by whoever takes it first
  if (!await db.cmd('DEL', key) || !await member(db, email)) return null;
  const token = randomBytes(32).toString('base64url');
  await db.cmd('SET', `pk:sess:${sha(token)}`, email, 'EX', SESSION);
  await touch(db, email, m => { m.seen = new Date().toISOString(); });
  return token;
}
export async function signedIn(db: Store, token: string | null): Promise<Member | null> {
  if (!token || token.length > 100) return null;
  const email = await db.cmd<string | null>('GET', `pk:sess:${sha(token)}`);
  return email ? member(db, email) : null;
}
export const signOut = (db: Store, token: string | null) => token ? db.cmd('DEL', `pk:sess:${sha(token)}`) : null;

export const COOKIE = 'pk_adv';
export const cookieOf = (req: Request) => new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(req.headers.get('cookie') || '')?.[1] || null;
export function setCookie(token: string | null, url: string): string {
  const local = /^(localhost|127\.0\.0\.1)$/.test(new URL(url).hostname);
  return `${COOKIE}=${token || ''}; Path=/api/radgiver; HttpOnly; SameSite=Strict; Max-Age=${token ? SESSION : 0}${local ? '' : '; Secure'}`;
}

export const Profile = z.object({
  name: z.string().trim().min(2).max(80), role: z.enum(ROLES), work: z.string().trim().min(2).max(120), terms: z.literal(true),
  /** the terms the page showed */
  v: z.string().max(10).optional(),
});
