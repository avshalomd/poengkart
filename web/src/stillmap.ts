/* The map before the map engine. MapLibre is 300 kB over the wire and most of
   a second of a phone's processor before it draws anything, and nothing about
   a dot needs it: a dot is an HTML element at a projected point. So the app
   starts on this — a coastline drawn in SVG (tools/make_coast.mjs) under the
   same dots, clusters, tooltip and buttons, which can be dragged, zoomed,
   filtered and clicked — and map.ts mountEngine() puts the real map in its
   place, at the same centre and zoom, once it has come.

   It answers the part of MapLibre's interface the app uses (AppMap), in
   MapLibre's own units, and moves without flights: a flight is the engine's. */
import { drawCoast } from './coast';
import { type Box, fitCamera, latOf, type LngLat, lngOf, mercX, mercY, type Pad, TILE } from './geo';

export interface MapButton { onAdd(map: AppMap): HTMLElement; onRemove(): void }
interface Move { center?: LngLat; zoom?: number; animate?: boolean; duration?: number }
type Handler = (e?: any) => void;
/** What the app asks of a map, whichever of the two is on screen. */
export interface AppMap {
  project(at: LngLat): { x: number; y: number };
  getZoom(): number;
  getCenter(): { lng: number; lat: number };
  getBounds(): Pick<Box, 'getWest' | 'getSouth' | 'getEast' | 'getNorth'>;
  fitBounds(b: [LngLat, LngLat], o?: { padding?: Pad; animate?: boolean; duration?: number }): unknown;
  jumpTo(o: Move): unknown; easeTo(o: Move): unknown; flyTo(o: Move): unknown;
  panBy(by: [number, number], o?: { animate?: boolean }): unknown;
  zoomIn(): unknown; zoomOut(): unknown;
  resize(): unknown; isMoving(): boolean; remove(): void;
  on(type: string, fn: Handler): unknown; once(type: string, fn: Handler): unknown;
  addControl(c: MapButton, corner?: string): unknown;
  setStyle(url: string): unknown;
  getContainer(): HTMLElement; getCanvasContainer(): HTMLElement; getCanvas(): HTMLElement;
}

const div = (cls: string, into: Element) => {
  const e = document.createElement('div');
  e.className = cls;
  into.appendChild(e);
  return e;
};

export class StillMap implements AppMap {
  readonly root: HTMLElement;        // everything it put in the container
  private canvas: HTMLElement;
  private corner: HTMLElement;
  private heard: Record<string, Handler[]> = {};
  private held = new Map<number, { x: number; y: number }>();   // the fingers down
  private settle: ReturnType<typeof setTimeout> | null = null;
  private freed: (() => void)[] = [];
  W = 0; H = 0; x = 0.5; y = 0.5; z = 0;

  constructor(private container: HTMLElement, private o: { minZoom: number; maxZoom: number; label: string; bounds?: Box; padding?: Pad }) {
    // the shell's own still picture is taken over, so the coast never blinks
    this.root = container.querySelector('.stillmap') || div('stillmap', container);
    this.root.classList.add('maplibregl-canvas-container', 'maplibregl-interactive', 'maplibregl-touch-zoom-rotate', 'maplibregl-touch-drag-pan');
    container.classList.add('maplibregl-map');
    this.canvas = div('maplibregl-canvas', this.root);
    this.canvas.tabIndex = 0;
    this.canvas.setAttribute('role', 'region');
    this.canvas.setAttribute('aria-label', o.label);
    container.querySelector(':scope > .maplibregl-control-container')?.remove();
    this.corner = div('maplibregl-ctrl-bottom-right', div('maplibregl-control-container', container));
    // The engine credits its tiles in this corner. The line's room is kept from
    // the start, or the buttons above it would step up as it came.
    const credit = div('maplibregl-ctrl maplibregl-ctrl-attrib credit-room', this.corner);
    credit.textContent = '© OSM © CARTO'; credit.style.visibility = 'hidden'; credit.setAttribute('aria-hidden', 'true');
    this.measure();
    if (o.bounds) this.fitBounds(o.bounds.toArray(), { padding: o.padding });
    this.listen();
  }
  private measure() { this.W = this.container.clientWidth; this.H = this.container.clientHeight; }
  private get world() { return TILE * 2 ** this.z; }
  private fire(type: string) { for (const f of [...this.heard[type] || []]) f(); }
  on(type: string, fn: Handler) { (this.heard[type] ||= []).push(fn); return this; }
  once(type: string, fn: Handler) {
    const one = () => { this.heard[type] = this.heard[type].filter(f => f !== one); fn(); };
    return this.on(type, one);
  }

  /* ---------- the camera ---------- */
  private set(x: number, y: number, z: number, more = false) {
    const zoomed = z !== this.z;
    if (!this.settle) this.fire('movestart');
    this.z = Math.min(this.o.maxZoom, Math.max(this.o.minZoom, z));
    this.x = x; this.y = Math.min(1, Math.max(0, y));
    drawCoast(this.root.querySelector('.coast'), this, this.W, this.H);
    this.fire('move');
    if (zoomed) this.fire('zoom');
    // a drag or a wheel sends many of these: the clusters are redrawn once it
    // pauses, as the engine's own moveend has them
    if (this.settle) clearTimeout(this.settle);
    this.settle = null;
    if (more) this.settle = setTimeout(() => { this.settle = null; this.fire('moveend'); }, 120);
    else this.fire('moveend');
    return this;
  }
  jumpTo(o: Move) {
    const [lng, lat] = o.center || [lngOf(this.x), latOf(this.y)];
    return this.set(mercX(lng), mercY(lat), o.zoom ?? this.z);
  }
  easeTo(o: Move) { return this.jumpTo(o); }
  flyTo(o: Move) { return this.jumpTo(o); }
  fitBounds([[w, s], [e, n]]: [LngLat, LngLat], o: { padding?: Pad } = {}) {
    const c = fitCamera({ w, s, e, n } as Box, this.W, this.H, o.padding || { top: 0, left: 0, bottom: 0, right: 0 }, this.o.maxZoom);
    return c ? this.set(c.x, c.y, c.zoom) : this;
  }
  panBy([dx, dy]: [number, number]) { return this.set(this.x + dx / this.world, this.y + dy / this.world, this.z); }
  zoomIn() { return this.set(this.x, this.y, Math.floor(this.z + 1e-6) + 1); }
  zoomOut() { return this.set(this.x, this.y, Math.ceil(this.z - 1e-6) - 1); }
  // about a point of the container, which stays under the finger
  private zoomAt(px: number, py: number, dz: number, dx = 0, dy = 0) {
    const z = Math.min(this.o.maxZoom, Math.max(this.o.minZoom, this.z + dz));
    const s0 = this.world, s1 = TILE * 2 ** z, ax = px - this.W / 2, ay = py - this.H / 2;
    this.set(this.x + ax / s0 - (ax + dx) / s1, this.y + ay / s0 - (ay + dy) / s1, z, true);
  }
  project([lng, lat]: LngLat) {
    return { x: (mercX(lng) - this.x) * this.world + this.W / 2, y: (mercY(lat) - this.y) * this.world + this.H / 2 };
  }
  getZoom() { return this.z; }
  getCenter() { return { lng: lngOf(this.x), lat: latOf(this.y) }; }
  getBounds() {
    const dx = this.W / 2 / this.world, dy = this.H / 2 / this.world;
    const w = lngOf(this.x - dx), e = lngOf(this.x + dx), s = latOf(this.y + dy), n = latOf(this.y - dy);
    return { getWest: () => w, getEast: () => e, getSouth: () => s, getNorth: () => n };
  }
  resize() {
    const { W, H } = this;
    this.measure();
    return W === this.W && H === this.H ? this : this.set(this.x, this.y, this.z);
  }
  isMoving() { return !!this.settle; }

  /* ---------- fingers, mouse, wheel ---------- */
  private listen() {
    const at = (e: MouseEvent) => { const r = this.container.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    let from: { x: number; y: number } | null = null;      // a press that has not become a drag
    this.root.addEventListener('pointerdown', e => {
      if (e.button) return;
      const p = at(e);
      if (!this.held.size) from = p;
      this.held.set(e.pointerId, p);
    });
    this.root.addEventListener('pointermove', e => {
      const was = this.held.get(e.pointerId);
      if (!was) return;
      const p = at(e);
      if (from && this.held.size === 1 && Math.hypot(p.x - from.x, p.y - from.y) < 4) return;
      // captured from here on, so the dot under the finger is not clicked at the end
      if (from) { from = null; this.root.setPointerCapture?.(e.pointerId); }
      const other = [...this.held].find(([id]) => id !== e.pointerId)?.[1];
      if (other) {
        const mid = { x: (was.x + other.x) / 2, y: (was.y + other.y) / 2 };
        const dz = Math.log2((Math.hypot(p.x - other.x, p.y - other.y) || 1) / (Math.hypot(was.x - other.x, was.y - other.y) || 1));
        this.zoomAt(mid.x, mid.y, dz, (p.x - was.x) / 2, (p.y - was.y) / 2);
      } else this.zoomAt(p.x, p.y, 0, p.x - was.x, p.y - was.y);
      this.held.set(e.pointerId, p);
    });
    const up = (e: PointerEvent) => {
      this.held.delete(e.pointerId);
      if (!this.held.size) { from = null; this.freed.splice(0).forEach(f => f()); }
    };
    this.root.addEventListener('pointerup', up);
    this.root.addEventListener('pointercancel', up);
    this.root.addEventListener('wheel', e => {
      e.preventDefault();
      const p = at(e);
      this.zoomAt(p.x, p.y, Math.max(-1, Math.min(1, -e.deltaY * (e.deltaMode === 1 ? 40 : 1) / 450)));
    }, { passive: false });
  }
  /** Resolves when no finger or button is down and nothing is still settling:
      the moment the engine can take over without dropping a drag. */
  async atRest() {
    if (this.held.size) await new Promise<void>(r => this.freed.push(r));
    if (this.settle) await new Promise<void>(r => this.once('moveend', r));
  }

  addControl(c: MapButton) {
    // MapLibre stacks a bottom corner upwards: the later one stands above
    this.corner.prepend(c.onAdd(this));
    return this;
  }
  get controls() { return [...this.corner.querySelectorAll<HTMLElement>(':scope > .maplibregl-ctrl-group')].reverse(); }
  setStyle() { return this; }                    // its two colours are the stylesheet's
  getContainer() { return this.container; }
  getCanvasContainer() { return this.root; }
  getCanvas() { return this.canvas; }
  remove() {
    if (this.settle) clearTimeout(this.settle);
    this.root.remove();
    this.corner.parentElement?.remove();
  }
}
