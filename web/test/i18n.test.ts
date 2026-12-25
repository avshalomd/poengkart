import { describe, it, expect } from 'vitest';
import { T, t, schoolYear, isoDay } from '../src/i18n';
import { S } from '../src/state';

// A handful of T[key].no/en are functions whose first argument is not a
// generic count but a specific shape (an array of years, or a CATS code) and
// index into a lookup with no fallback — calling them with (1,1,1,1,1,1)
// throws instead of returning a string. Give those two real-shaped input.
const CALL_ARGS: Record<string, any[]> = {
  yearsOr: [['2025', '2026']],
  legendCat: ['ST'],
  introUpdated: ['2026-10-11'],
};

describe('i18n', () => {
  it('every key has a Norwegian and an English form of the same kind', () => {
    for (const [k, v] of Object.entries(T as Record<string, any>)) {
      expect(v, k).toHaveProperty('no'); expect(v, k).toHaveProperty('en');
      expect(typeof v.no, k).toBe(typeof v.en);
      if (typeof v.no === 'function') expect(v.no.length, `${k} arity`).toBe(v.en.length);
    }
  });
  it('t() follows S.lang and passes arguments through', () => {
    S.lang = 'no'; const no = t('introScope', 217, 8, 2012, 2026);
    S.lang = 'en'; const en = t('introScope', 217, 8, 2012, 2026);
    expect(no).toContain('217'); expect(en).toContain('217'); expect(no).not.toBe(en);
  });
  it('the last-updated line spells the day out and says nothing for a malformed date', () => {
    S.lang = 'no'; expect(t('introUpdated', '2026-10-11')).toBe('Tallene ble sist oppdatert 11. oktober 2026.');
    expect(t('introUpdated', '2027-01-03')).toBe('Tallene ble sist oppdatert 3. januar 2027.');
    S.lang = 'en'; expect(t('introUpdated', '2026-10-11')).toBe('Figures last updated 11 October 2026.');
    for (const bad of ['', '2026-13-01', '2026-10-00', '11.10.2026', undefined, 1]) expect(t('introUpdated', bad), String(bad)).toBe('');
    expect(isoDay('2026-12-31')).toEqual({ y: 2026, m: 11, d: 31 });
    S.lang = 'no';
  });
  // docs/ui-rules.md: words are joined by a sentence or a layout, not by a sign
  it('no string joins words with a separator character', () => {
    for (const [k, v] of Object.entries(T as Record<string, any>)) for (const form of ['no', 'en']) {
      const s = typeof v[form] === 'function' ? v[form](...(CALL_ARGS[k] ?? [1, 1, 1, 1, 1, 1])) : JSON.stringify(v[form]);
      expect(String(s), `${k}.${form}`).not.toMatch(/ [·|•] /);
    }
  });
  it('no string contains a coined term the glossary forbids', () => {
    const banned = /\b(cut-off|cutoff|high school|grade 1[123]|priority quota)\b/i;
    for (const [k, v] of Object.entries(T as Record<string, any>)) for (const form of ['no', 'en']) {
      const args = CALL_ARGS[k] ?? [1, 1, 1, 1, 1, 1];
      const s = typeof v[form] === 'function' ? v[form](...args) : v[form];
      expect(String(s), `${k}.${form}`).not.toMatch(banned);
    }
  });
});

// the forecast is said as the school year it starts, as the counties write it
describe('schoolYear', () => {
  it('turns an intake year into the school year it starts', () => {
    expect(schoolYear(2027)).toBe('2027/28');
    expect(schoolYear('2026')).toBe('2026/27');
    expect(schoolYear(2099)).toBe('2099/00');
  });
});
