import { describe, expect, it } from 'vitest';
import { morph, Pace, wholeWords, wrapWords } from '../src/radgiver-flow';

const el = (html: string) => Object.assign(document.createElement('div'), { innerHTML: html });

describe('the words of an answer', () => {
  it('come out evenly when the text arrives in bursts, and all of it comes out', () => {
    const p = new Pace(), steps: number[] = [];
    let length = 0, was = 0;
    // 60 letters every fifth of a second for two seconds, at 60 frames a second
    for (let f = 0; f < 240; f++) {
      if (f < 120 && f % 12 === 0) length += 60;
      const now = p.at(1000 + f * 1000 / 60, length, f >= 120);
      if (f > 40 && f < 120) steps.push(now - was);
      was = now;
    }
    expect(Math.max(...steps) / Math.min(...steps)).toBeLessThan(2);
    expect(was).toBe(600);
  });
  it('are never shown cut in two before the text is complete', () => {
    expect(wholeWords('Grensen er 45,3 poeng', 13)).toBe('Grensen er ');
    expect(wholeWords('Grensen', 3)).toBe('');
    expect(wholeWords('Grensen er', 10)).toBe('Grensen er');
  });
  it('stay the same elements while more words come, so each fades in once', () => {
    const page = el('<div class="md"></div><ul class="work"><li>Tenker</li></ul>'), work = page.querySelector('.work');
    const draw = (md: string) => { const next = el(`<div class="md">${md}</div><ul class="work"><li>Skriver</li></ul>`); wrapWords(next.querySelector('.md')!); morph(page, next); };
    draw('<p>Grensen er</p>');
    const first = page.querySelector('.w');
    draw('<p>Grensen er <strong>45,3 poeng</strong></p><p>I 2026</p>');
    expect(page.querySelector('.w')).toBe(first);
    expect(page.querySelector('.work')).toBe(work);
    expect(page.textContent).toBe('Grensen er 45,3 poengI 2026Skriver');
    expect(page.querySelectorAll('.w')).toHaveLength(6);
    draw('<p>Grensen</p>');
    expect(page.querySelector('.md')!.textContent).toBe('Grensen');
  });
  it('leave a chart alone that is already there', () => {
    const page = el('<figure data-k="a"><p class="tip">2024</p></figure>');
    morph(page, el('<figure data-k="a"><p class="tip" hidden></p></figure>'));
    expect(page.textContent).toBe('2024');
    morph(page, el('<figure data-k="b">ny</figure>'));
    expect(page.textContent).toBe('ny');
  });
});
