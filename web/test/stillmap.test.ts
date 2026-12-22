import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { loadFixtures } from './fixtures';
import { Box, fitCamera } from '../src/geo';
import { StillMap } from '../src/stillmap';
import { createMap, drawMarkers, homeBounds, initMap, mountEngine } from '../src/map';
import { initHelpers } from '../src/helpers';
import { initListview } from '../src/listview';
import { addLocateControl } from '../src/locate';
import { S } from '../src/state';

const sized = (W: number, H: number) => {
  const el = document.getElementById('map')!;
  Object.defineProperty(el, 'clientWidth', { value: W, configurable: true });
  Object.defineProperty(el, 'clientHeight', { value: H, configurable: true });
  return el;
};
const map = (W = 800, H = 600) => new StillMap(sized(W, H), { minZoom: -1, maxZoom: 18, label: 'Kart', bounds: new Box(4, 58, 13, 65), padding: { left: 100, top: 20, right: 10, bottom: 60 } });
const press = (el: Element, type: string, x: number, y: number, id = 1) => {
  const e: any = new Event(type, { bubbles: true });
  Object.assign(e, { clientX: x, clientY: y, pointerId: id, button: 0 });
  el.dispatchEvent(e);
};

describe('the map before the engine', () => {
  it('fits a box inside the padding, touching it on the tight side', () => {
    const m = map(), sw = m.project([4, 58]), ne = m.project([13, 65]);
    expect(sw.y - ne.y).toBeCloseTo(520, 6);                         // 600 less the 80 of padding: the height is tight
    expect([ne.y, sw.y].map(Math.round)).toEqual([20, 540]);
    expect((sw.x + ne.x) / 2).toBeCloseTo((100 + 790) / 2, 6);       // centred in what is left
    expect(fitCamera(new Box(4, 58, 13, 65), 100, 600, { left: 60, right: 60, top: 0, bottom: 0 }, 18)).toBeNull();
  });
  it('projects, bounds and centre agree', () => {
    const m = map(), b = m.getBounds(), c = m.getCenter();
    const at = (ll: [number, number]) => { const p = m.project(ll); return [Math.round(p.x), Math.round(p.y)].map(v => v || 0); };
    expect(at([b.getWest(), b.getNorth()])).toEqual([0, 0]);
    expect(at([b.getEast(), b.getSouth()])).toEqual([800, 600]);
    expect(at([c.lng, c.lat])).toEqual([400, 300]);
  });
  it('a wheel keeps the point under the pointer, and tells the clusters once it has stopped', () => {
    const m = map(), moved = vi.fn(), ended = vi.fn();
    m.on('move', moved); m.on('moveend', ended);
    const b = m.getBounds(), w = b.getWest() + (b.getEast() - b.getWest()) / 4, p = m.project([w, 62]);
    for (let i = 0; i < 3; i++) {
      const e: any = new Event('wheel', { bubbles: true, cancelable: true });
      Object.assign(e, { deltaY: -100, deltaMode: 0, clientX: p.x, clientY: p.y });
      m.getCanvasContainer().dispatchEvent(e);
    }
    const q = m.project([w, 62]);
    expect([q.x, q.y].map(v => v.toFixed(3))).toEqual([p.x, p.y].map(v => v.toFixed(3)));
    expect(moved).toHaveBeenCalledTimes(3);
    expect(ended).not.toHaveBeenCalled();
    expect(m.isMoving()).toBe(true);
    vi.advanceTimersByTime(200);
    expect(ended).toHaveBeenCalledTimes(1);
  });
  it('one finger drags, two pinch about their middle, and a press that does not move is not a drag', async () => {
    const m = map(), el = m.getCanvasContainer(), z = m.getZoom(), at = m.project([10, 62]);
    press(el, 'pointerdown', 300, 300); press(el, 'pointermove', 302, 301); press(el, 'pointerup', 302, 301);
    expect(m.project([10, 62])).toEqual(at);
    press(el, 'pointerdown', 300, 300); press(el, 'pointermove', 340, 280);
    expect(m.project([10, 62]).x - at.x).toBeCloseTo(40, 6);
    expect(m.project([10, 62]).y - at.y).toBeCloseTo(-20, 6);
    // the engine waits for the finger
    let rest = false;
    const waiting = m.atRest().then(() => { rest = true; });
    await Promise.resolve();
    expect(rest).toBe(false);
    press(el, 'pointerup', 340, 280); vi.advanceTimersByTime(200); await Promise.resolve(); vi.advanceTimersByTime(200);
    await waiting;
    expect(rest).toBe(true);
    press(el, 'pointerdown', 300, 300, 1); press(el, 'pointerdown', 500, 300, 2);
    press(el, 'pointermove', 700, 300, 2);
    expect(m.getZoom() - z).toBeCloseTo(1, 6);           // twice as far apart
  });
  it('never leaves the zooms the app allows', () => {
    const m = map();
    m.jumpTo({ zoom: 40 }); expect(m.getZoom()).toBe(18);
    m.jumpTo({ zoom: -9 }); expect(m.getZoom()).toBe(-1);
    m.zoomIn(); expect(m.getZoom()).toBe(0);
  });
});

describe('the engine taking over', () => {
  beforeEach(() => { loadFixtures(); initHelpers(); initListview(); initMap(); sized(1400, 900); S.HOME = homeBounds(); createMap(); addLocateControl(); drawMarkers(); });
  afterEach(() => { S.map = null; });
  it('keeps the very same dots and buttons, and the focus', async () => {
    const pane = document.querySelector('.pk-pane')!, dots = [...pane.querySelectorAll('.pk-cluster, .pk-dot')];
    const zoom = document.querySelector('.pk-zoom-in')!;
    expect(dots.length).toBeGreaterThan(0);
    const held = pane.querySelector<HTMLElement>('[tabindex="0"]')!;
    held.focus();
    expect(await mountEngine()).toBe(true);
    expect(S.map).not.toBeInstanceOf(StillMap);
    expect(document.querySelectorAll('.pk-pane').length).toBe(1);
    expect(S.map!.getCanvasContainer().contains(pane)).toBe(true);
    expect(dots.every(d => d.isConnected)).toBe(true);
    expect(document.querySelectorAll('.pk-zoom-in').length).toBe(1);
    expect(document.querySelector('.pk-zoom-in')).toBe(zoom);
    expect(document.activeElement).toBe(held);
    expect(document.querySelector('.stillmap')).toBeNull();
    const z = S.map!.getZoom();
    (zoom as HTMLElement).click();
    expect(S.map!.getZoom()).toBe(z + 1);
  });
});
