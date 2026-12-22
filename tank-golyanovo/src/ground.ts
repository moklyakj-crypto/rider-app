import type { Flat } from './sim/geom';
import type { World } from './sim/world';

export const PAL = {
  yard: '#a9ab86', grass: '#8fa86a', park: '#86a463', wood: '#6f9155', pitch: '#c08a63', parking: '#8d9096',
  road: '#5d626b', service: '#7a7e86', walk: '#c9c2b2', path: '#c4b9a2', mark: '#eceae2', water: '#5b93ad', bank: '#8f9a78',
};
export const FLOOR = 3;
const SUN = [0.5, 0.36]; // куда и насколько тянется тень на метр высоты
export const TILE = 64;

interface Shape { path: Path2D; x0: number; z0: number; x1: number; z1: number; w: number }

export const polyPath = (p: Flat, path = new Path2D()) => {
  path.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) path.lineTo(p[i], p[i + 1]);
  path.closePath();
  return path;
};
const linePath = (p: Flat) => {
  const path = new Path2D();
  path.moveTo(p[0], p[1]);
  for (let i = 2; i < p.length; i += 2) path.lineTo(p[i], p[i + 1]);
  return path;
};
const shape = (p: Flat, path: Path2D, w = 0, pad = w): Shape => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (let i = 0; i < p.length; i += 2) { x0 = Math.min(x0, p[i]); x1 = Math.max(x1, p[i]); z0 = Math.min(z0, p[i + 1]); z1 = Math.max(z1, p[i + 1]); }
  return { path, x0: x0 - pad, z0: z0 - pad, x1: x1 + pad, z1: z1 + pad, w };
};

export interface Label { text: string; x: number; z: number; a: number }

/** Неподвижная часть карты. Рисуется один раз по квадратам и дальше берётся готовой картинкой. */
export class Ground {
  private areas: { k: string; s: Shape }[];
  private water: Shape[]; private streams: Shape[];
  private streets: Shape[]; private service: Shape[]; private paths: Shape[]; private zebra: Shape[];
  private shadows: Shape[];
  readonly labels: Label[] = [];
  private tiles = new Map<string, HTMLCanvasElement>();
  private scale = 0;

  constructor(private world: World) {
    const m = world.map;
    this.areas = m.areas.map((a) => ({ k: a.k, s: shape(a.p, polyPath(a.p)) }));
    this.water = m.water.map((p) => shape(p, polyPath(p), 0, 3));
    this.streams = m.streams.map((p) => shape(p, linePath(p), 3));
    this.streets = m.roads.filter((r) => !r.s).map((r) => shape(r.p, linePath(r.p), r.w, r.w + 6));
    this.service = m.roads.filter((r) => r.s).map((r) => shape(r.p, linePath(r.p), r.w));
    this.paths = m.paths.filter((p) => !p.x).map((p) => shape(p.p, linePath(p.p), p.w));
    this.zebra = m.paths.filter((p) => p.x).map((p) => shape(p.p, linePath(p.p), p.w));
    this.shadows = m.buildings.map((b) => {
      const h = b.l * FLOOR, sx = SUN[0] * h, sz = SUN[1] * h, path = polyPath(b.p), p = b.p, far: number[] = [];
      for (let i = 0; i < p.length; i += 2) far.push(p[i] + sx, p[i + 1] + sz);
      polyPath(far, path);
      for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
        const q = [p[j], p[j + 1], p[i], p[i + 1], p[i] + sx, p[i + 1] + sz, p[j] + sx, p[j + 1] + sz];
        const cross = (q[2] - q[0]) * sz - (q[3] - q[1]) * sx;
        polyPath(cross > 0 ? q : [q[0], q[1], q[6], q[7], q[4], q[5], q[2], q[3]], path); // одинаковый обход, чтобы заливка не вычиталась
      }
      return shape([...p, ...far], path);
    });
    this.placeLabels();
  }

  private placeLabels() {
    const taken: Label[] = [];
    for (const r of this.world.map.roads) {
      if (!r.n || r.w < 6) continue;
      const need = r.n.length * 1.75 + 4;
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const dx = r.p[i + 2] - r.p[i], dz = r.p[i + 3] - r.p[i + 1], L = Math.hypot(dx, dz);
        if (L < need) continue;
        let a = Math.atan2(dz, dx);
        if (a > Math.PI / 2 - 0.01) a -= Math.PI; else if (a <= -Math.PI / 2 - 0.01) a += Math.PI;
        const n = Math.max(1, Math.floor(L / 130));
        for (let k = 0; k < n; k++) {
          const t = (k + 0.5) / n, l = { text: r.n, x: r.p[i] + dx * t, z: r.p[i + 1] + dz * t, a };
          if (taken.some((o) => (o.text === l.text ? 95 : 26) ** 2 > (o.x - l.x) ** 2 + (o.z - l.z) ** 2)) continue;
          taken.push(l);
        }
      }
    }
    this.labels.push(...taken);
  }

  private paint(c: CanvasRenderingContext2D, x0: number, z0: number, x1: number, z1: number, detail: boolean, flat = false) {
    const vis = (s: Shape) => s.x1 > x0 && s.x0 < x1 && s.z1 > z0 && s.z0 < z1;
    const strokes = (l: Shape[], color: string, extra = 0) => {
      c.strokeStyle = color;
      for (const s of l) if (vis(s)) { c.lineWidth = s.w + extra; c.stroke(s.path); }
    };
    c.fillStyle = PAL.yard; c.fillRect(x0, z0, x1 - x0, z1 - z0);
    c.lineCap = 'round'; c.lineJoin = 'round';
    for (const { k, s } of this.areas) if (vis(s)) {
      c.fillStyle = PAL[k as 'grass']; c.fill(s.path);
      if (detail && k === 'pitch') { c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 0.18; c.stroke(s.path); }
    }
    if (detail) {
      // пятна травы, чтобы дворы не были плоскими
      const h = (v: number) => { const s = Math.sin(v) * 43758.5; return s - Math.floor(s); };
      for (let z = Math.floor(z0 / 4) * 4 - 4; z < z1 + 4; z += 4) for (let x = Math.floor(x0 / 4) * 4 - 4; x < x1 + 4; x += 4) {
        const r = h(x * 12.9 + z * 78.2);
        c.fillStyle = r < 0.5 ? 'rgba(60,85,40,.055)' : 'rgba(235,235,190,.05)';
        c.beginPath(); c.arc(x + h(x + z * 3.1) * 4, z + h(z + x * 1.7) * 4, 0.5 + r * 1.3, 0, 7); c.fill();
      }
      // парковки и площадки поверх пятен
      for (const { k, s } of this.areas) if ((k === 'parking' || k === 'pitch') && vis(s)) { c.fillStyle = PAL[k as 'parking']; c.fill(s.path); }
    }
    for (const s of this.water) if (vis(s)) {
      c.fillStyle = PAL.water; c.strokeStyle = PAL.bank; c.lineWidth = 2.4; c.stroke(s.path); c.fill(s.path);
    }
    strokes(this.streams, PAL.bank, 1.4); strokes(this.streams, PAL.water);
    strokes(this.paths, PAL.path);
    c.lineCap = 'butt'; strokes(this.streets, PAL.walk, 6); c.lineCap = 'round';
    strokes(this.service, '#6d7179', 0.5); strokes(this.service, PAL.service);
    strokes(this.streets, '#e6e1d4', 0.5); strokes(this.streets, PAL.road);
    if (detail) {
      c.lineCap = 'butt'; c.strokeStyle = PAL.mark; c.lineWidth = 0.18; c.setLineDash([3, 4]);
      for (const s of this.streets) if (s.w >= 8 && vis(s)) c.stroke(s.path);
      c.setLineDash([0.55, 0.6]); strokes(this.zebra, PAL.mark);
      c.setLineDash([]);
      if (flat) return; // в 3D тени настоящие, а названия улиц — отдельные надписи
      c.fillStyle = 'rgba(28,34,54,.30)';
      const all = new Path2D();
      for (const s of this.shadows) if (vis(s)) all.addPath(s.path);
      c.fill(all);
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 2.9px "Arial Narrow", Arial, sans-serif';
      for (const l of this.labels) if (l.x > x0 - 40 && l.x < x1 + 40 && l.z > z0 - 40 && l.z < z1 + 40) {
        c.save(); c.translate(l.x, l.z); c.rotate(l.a);
        c.lineWidth = 0.9; c.strokeStyle = PAL.road; c.strokeText(l.text, 0, 0);
        c.fillStyle = '#fffdf4'; c.fillText(l.text, 0, 0); c.restore();
      }
    }
  }

  setScale(s: number) { if (s !== this.scale) { this.scale = s; this.tiles.clear(); } }

  /** Рисует видимые квадраты; контекст уже в метрах. */
  draw(ctx: CanvasRenderingContext2D, x0: number, z0: number, x1: number, z1: number) {
    const i0 = Math.floor(x0 / TILE), i1 = Math.floor(x1 / TILE), j0 = Math.floor(z0 / TILE), j1 = Math.floor(z1 / TILE);
    let fresh = 0;
    for (let i = i0 - 1; i <= i1 + 1; i++) for (let j = j0 - 1; j <= j1 + 1; j++) {
      const key = i + ',' + j, seen = i >= i0 && i <= i1 && j >= j0 && j <= j1;
      let t = this.tiles.get(key);
      if (!t) {
        if (!seen && fresh) continue; // соседние квадраты готовим заранее, по одному за кадр
        fresh++;
        t = document.createElement('canvas');
        t.width = t.height = Math.ceil(TILE * this.scale);
        const c = t.getContext('2d', { alpha: false })!, k = t.width / TILE;
        c.setTransform(k, 0, 0, k, -i * TILE * k, -j * TILE * k);
        this.paint(c, i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE, true);
      } else this.tiles.delete(key);
      this.tiles.set(key, t); // недавно использованные — в конец
      if (seen) ctx.drawImage(t, i * TILE, j * TILE, TILE + 0.06, TILE + 0.06);
    }
    const keep = (i1 - i0 + 3) * (j1 - j0 + 3) + 4;
    for (const k of this.tiles.keys()) {
      if (this.tiles.size <= keep) break;
      const old = this.tiles.get(k)!; old.width = old.height = 0; // Safari отдаёт память сразу
      this.tiles.delete(k);
    }
  }

  /** Квадрат карты без теней и надписей: покрытие земли для 3D. */
  texture(i: number, j: number, px: number): HTMLCanvasElement {
    const cv = document.createElement('canvas'), k = px / TILE;
    cv.width = cv.height = px;
    const c = cv.getContext('2d', { alpha: false })!;
    c.setTransform(k, 0, 0, k, -i * TILE * k, -j * TILE * k);
    this.paint(c, i * TILE, j * TILE, (i + 1) * TILE, (j + 1) * TILE, true, true);
    return cv;
  }

  /** Вся карта одной картинкой для мини-карты. */
  overview(k: number, houses = true): HTMLCanvasElement {
    const { hx, hz } = this.world, cv = document.createElement('canvas');
    cv.width = Math.ceil(hx * 2 * k); cv.height = Math.ceil(hz * 2 * k);
    const c = cv.getContext('2d')!;
    c.setTransform(k, 0, 0, k, hx * k, hz * k);
    this.paint(c, -hx, -hz, hx, hz, false);
    c.fillStyle = '#4a4f5e';
    if (houses) for (const b of this.world.map.buildings) c.fill(polyPath(b.p));
    return cv;
  }
}
