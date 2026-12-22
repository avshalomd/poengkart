/* The map's arithmetic, without the map: Web Mercator on the unit square, the
   box a set of points fills, and the zoom that fits a box into a rectangle.
   It is MapLibre's own (512px tiles, so zoom 0 is a 512px world), kept here
   because the first frame is placed before the engine has been downloaded. */
export type LngLat = [number, number];

export const TILE = 512;
export const mercX = (lng: number) => (lng + 180) / 360;
export const mercY = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) / (2 * Math.PI);
export const lngOf = (x: number) => x * 360 - 180;
export const latOf = (y: number) => (Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 4 / Math.PI - 1) * 90;

/** west, south, east, north */
export class Box {
  constructor(public w: number, public s: number, public e: number, public n: number) {}
  // [lat, lon] pairs, as the data gives them
  static of(pts: [number, number][]) {
    const lats = pts.map(p => p[0]), lons = pts.map(p => p[1]);
    return new Box(Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats));
  }
  pad(f: number) {
    const dx = (this.e - this.w) * f, dy = (this.n - this.s) * f;
    return new Box(this.w - dx, this.s - dy, this.e + dx, this.n + dy);
  }
  getWest() { return this.w; } getSouth() { return this.s; } getEast() { return this.e; } getNorth() { return this.n; }
  toArray(): [LngLat, LngLat] { return [[this.w, this.s], [this.e, this.n]]; }
}

export interface Pad { top: number; left: number; bottom: number; right: number }
/** The camera that shows the whole box inside the padding of a W×H map, as
    MapLibre's cameraForBounds answers it for a map that is neither turned nor
    tilted; null where the padding leaves nothing to fit into. */
export function fitCamera(b: Box, W: number, H: number, pad: Pad, maxZoom: number) {
  const x0 = mercX(b.w), x1 = mercX(b.e), y0 = mercY(b.n), y1 = mercY(b.s);
  const w = W - pad.left - pad.right, h = H - pad.top - pad.bottom;
  if (w <= 0 || h <= 0) return null;
  const zoom = Math.min(maxZoom, Math.log2(Math.min(w / (x1 - x0), h / (y1 - y0)) / TILE));
  const s = TILE * 2 ** zoom;
  // the box's middle sits in the middle of what the padding leaves
  return { zoom, x: (x0 + x1) / 2 - (pad.left - pad.right) / 2 / s, y: (y0 + y1) / 2 - (pad.top - pad.bottom) / 2 / s };
}
