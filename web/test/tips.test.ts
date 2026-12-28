import { describe, it, expect, vi } from 'vitest';
import { loadFixtures, DATA } from './fixtures';
import { stubMap } from './mapstub';
import { showTip, hideTip, bindTips, bindTitleTips, initTips } from '../src/tips';
import { openSide } from '../src/sidebar';
import { initHelpers, shownPrograms } from '../src/helpers';
import { initListview, renderListView, sortList } from '../src/listview';
import { t } from '../src/i18n';
import { S } from '../src/state';

const tip = () => document.getElementById('tip')!;
const mouse = (el: Element, type: string) => el.dispatchEvent(new PointerEvent(type, { pointerType: 'mouse' }));

describe('tooltips', () => {
  it('a tip is placed over the element and taken away again', () => {
    loadFixtures(); initHelpers();
    const el = document.getElementById('panel-sum')!;
    showTip(el, '<b>Vg1</b><br>Første året');
    expect(tip().hidden).toBe(false);
    expect(tip().classList.contains('on')).toBe(true);
    expect(tip().innerHTML).toContain('Vg1');
    expect(tip().style.left).toMatch(/px$/);
    expect(tip().style.top).toMatch(/px$/);
    hideTip();
    expect(tip().hidden).toBe(true);
    expect(tip().classList.contains('on')).toBe(false);
  });

  it('a row’s level chip explains itself on hover and on touch', () => {
    loadFixtures(); initHelpers(); initListview(); stubMap();
    S.allLevels = true;                    // the chip is on the rows only where the levels can differ
    openSide(DATA.schools.find((s: any) => shownPrograms(s).length > 1));
    const lv = document.querySelector('#s-list .prow .lv') as any;
    expect(lv.classList.contains('tipped')).toBe(true);
    mouse(lv, 'pointerenter');
    expect(tip().hidden).toBe(false);
    expect(tip().textContent).toContain(t('levels')[lv.textContent.trim()][0]);
    mouse(lv, 'pointerleave');
    expect(tip().hidden).toBe(true);
    // touch gets whatever hover gets, for as long as the text takes to read
    lv.click();
    expect(tip().hidden).toBe(false);
    vi.advanceTimersByTime(4000);
    expect(tip().hidden).toBe(false);
    vi.advanceTimersByTime(1500 + 65 * tip().textContent!.length);
    expect(tip().hidden).toBe(true);
  });

  it('the next tap puts a tapped tip away', () => {
    loadFixtures(); initHelpers(); initTips();
    const host = document.body.appendChild(document.createElement('div'));
    host.innerHTML = '<span class="tipped" title="Et inntak">1. inntak</span><p>annet</p>';
    bindTitleTips(host);
    const touch = (e: HTMLElement) => { e.dispatchEvent(Object.assign(new Event('pointerdown', { bubbles: true }), { pointerType: 'touch' })); e.click(); };
    touch(host.querySelector<HTMLElement>('.tipped')!);
    expect(tip().hidden).toBe(false);
    touch(host.querySelector<HTMLElement>('p')!);
    expect(tip().hidden).toBe(true);
  });

  it('a data-tip chip is bound the same way', () => {
    loadFixtures(); initHelpers(); initListview(); stubMap();
    const host = document.createElement('div');
    host.innerHTML = '<span class="soft" data-tip="Fortrinnsrett forklart">Fortrinnsrett</span>';
    document.body.appendChild(host);
    bindTips(host);
    const chip = host.querySelector('.soft') as any;
    mouse(chip, 'pointerenter');
    expect(tip().textContent).toBe('Fortrinnsrett forklart');
    mouse(chip, 'pointerleave');
    expect(tip().hidden).toBe(true);
  });

  it('a title on a plain element reaches touch, and one on a control is left alone', () => {
    loadFixtures(); initHelpers();
    const host = document.createElement('div');
    host.innerHTML = '<span id="plain" title="Et inntak">1. inntak</span>' +
                     '<button id="ctl" title="Knapp">Trykk</button>' +
                     '<span id="empty" title="">tom</span>';
    document.body.appendChild(host);
    bindTitleTips(host);
    const ev = () => new MouseEvent('click', { bubbles: true, cancelable: true });
    document.getElementById('plain')!.dispatchEvent(ev());
    expect(tip().hidden).toBe(false);
    expect(tip().textContent).toBe('Et inntak');
    hideTip();
    // a button keeps doing what it says: no tooltip shim on it
    document.getElementById('ctl')!.dispatchEvent(ev());
    expect(tip().hidden).toBe(true);
    document.getElementById('empty')!.dispatchEvent(ev());
    expect(tip().hidden).toBe(true);
  });

  it('a sort header explains itself without swallowing the tap that sorts', () => {
    loadFixtures(); initHelpers(); initListview(); stubMap();
    S.view = 'list';
    renderListView();
    vi.spyOn(window, 'matchMedia').mockImplementation(((q: string) => ({ matches: false, media: q })) as any);   // a finger
    const th = document.querySelector('#listview th.col-value') as any;
    const touch = new MouseEvent('click', { bubbles: true, cancelable: true });
    th.dispatchEvent(touch);
    expect(tip().hidden).toBe(false);
    // the th wraps its own sort button, so the tap must stay live
    expect(touch.defaultPrevented).toBe(false);
    // pressed on its button, the list is sorted first and the head is a new one:
    // the words belong to that, not to the corner of the window
    hideTip();
    const at = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect');
    th.querySelector('button').onclick = () => sortList('value');   // the page's own inline handler has no window here
    th.querySelector('button').click();
    expect(th.isConnected).toBe(false);
    expect(tip().hidden).toBe(false);
    expect(at.mock.contexts.some(e => (e as Element).matches('th.col-value') && (e as Element).isConnected)).toBe(true);
    // a mouse has read the title already
    hideTip();
    initTips();
    const press = document.querySelector('#listview th.col-value button') as any;
    press.dispatchEvent(Object.assign(new Event('pointerdown', { bubbles: true }), { pointerType: 'mouse' }));
    press.click();
    expect(tip().hidden).toBe(true);
  });
});
