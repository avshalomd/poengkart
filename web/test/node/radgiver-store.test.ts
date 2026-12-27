// The store: the stand-in in memory and the real one (Postgres, here inside the
// process) have to answer alike, or what the other tests hold is not what runs.
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { Memory, Postgres, type Store, under } from '../../../server/store.ts';

const pg = new PGlite();
let now = 0;
const sql = async (q: string, p?: unknown[]) => (await pg.query(q, p as any[])).rows as Record<string, any>[];
afterAll(() => pg.close());

describe.each<[string, () => Store]>([['in memory', () => new Memory(() => now)], ['Postgres', () => new Postgres(sql, () => now)]])('the store %s', (name, make) => {
  let db: Store;
  beforeEach(async () => { now = Date.now(); await pg.exec('drop table if exists radgiver'); db = make(); });
  it('keeps a value until it runs out', async () => {
    expect(await db.cmd('GET', 'a')).toBeNull();
    expect(await db.cmd('SET', 'a', "x'); drop table radgiver; --", 'EX', 60)).toBe('OK');
    await db.cmd('SET', 'b', 'æøå');
    expect(await db.cmd('MGET', 'b', 'c', 'a')).toEqual(['æøå', null, "x'); drop table radgiver; --"]);
    now += 61_000;
    expect(await db.cmd('GET', 'a')).toBeNull();
    expect(await db.cmd('GET', 'b')).toBe('æøå');
    await db.cmd('SET', 'a', '2');
    now += 1e9;
    expect(await db.cmd('GET', 'a')).toBe('2');
    expect([await db.cmd('DEL', 'a'), await db.cmd('DEL', 'a')]).toEqual([1, 0]);
  });
  it('counts, also when many ask at once, and starts over when the window ends', async () => {
    const all = await Promise.all(Array.from({ length: 12 }, () => under(db, 'n', 5, 600)));
    expect(all.filter(Boolean)).toHaveLength(5);
    now += 601_000;
    expect(await under(db, 'n', 5, 600)).toBe(true);
    await db.cmd('INCRBYFLOAT', 'usd', '0.001234'); await db.cmd('INCRBYFLOAT', 'usd', '0.000090');
    expect(Number(await db.cmd('GET', 'usd'))).toBeCloseTo(0.001324, 9);
    expect(await db.cmd('EXPIRE', 'nobody', 5)).toBe(0);
  });
  it('keeps the fields of a hash apart', async () => {
    expect(await db.cmd('HGETALL', 'h')).toEqual([]);
    await db.cmd('HSET', 'h', 'one', '1'); await db.cmd('HSET', 'h', 'two', '2'); await db.cmd('HSET', 'h', 'one', '3');
    expect((await db.cmd<string[]>('HGETALL', 'h')).sort()).toEqual(['2', '3', 'one', 'two']);
    expect([await db.cmd('HGET', 'h', 'one'), await db.cmd('HGET', 'h', 'no'), await db.cmd('HDEL', 'h', 'one'), await db.cmd('HDEL', 'h', 'one')]).toEqual(['3', null, 1, 0]);
    await db.cmd('DEL', 'h');
    expect(await db.cmd('HGETALL', 'h')).toEqual([]);
  });
  if (name === 'Postgres') it('deletes for good what has run out', async () => {
    await db.cmd('SET', 'old', 'a conversation', 'EX', 60);
    now += 61_000;
    await db.cmd('SET', 'new', '1');
    expect((await sql('select k from radgiver')).map(r => r.k)).toEqual(['new']);
  });
});
