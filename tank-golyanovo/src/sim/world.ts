import { type Flat, inPoly, nearSeg, rng, walkLine } from './geom';

export interface Building { p: Flat; l: number; i?: Flat[]; s?: string; n?: string;
  /** подъезды подряд: x, z, нормаль наружу x и z, номер (0 — неизвестен) */
  e?: number[];
  /** магазинная пристройка со сплошным остеклением */
  shop?: number }
export interface Road { p: Flat; w: number; n?: string; s?: number }
export interface Path { p: Flat; w: number; x?: number }
export type AreaKind = 'park' | 'wood' | 'grass' | 'pitch' | 'parking';
export interface MapData {
  meta: { source: string; date: string; lat0: number; lon0: number };
  size: number[];
  buildings: Building[]; roads: Road[]; paths: Path[];
  areas: { k: AreaKind; p: Flat }[];
  water: Flat[]; streams: Flat[]; fences: Flat[];
  trees: number[]; benches: number[]; gates: number[];
  /** магазины и кафе; own — занимает всё здание, g — в данных нет названия, только вид */
  signs: { x: number; z: number; t: string; c: string; own?: number; g?: number; brand?: string }[];
  /** машины у дома: x, z, угол */
  cars?: number[];
  /** остановки: место павильона, направление к дороге, название, маршруты */
  stops?: { x: number; z: number; nx: number; nz: number; t: string; r: string }[];
  /** замкнутая трасса электробуса и номера, которые по ней ходят */
  bus?: Flat; routes?: string[];
}

export type PropKind = 'tree' | 'bench' | 'fence' | 'lamp' | 'car' | 'stop';
export interface Prop { id: number; kind: PropKind; x: number; z: number; a: number; r: number; size: number; alive: boolean }

// признаки клеток растра
export const C = { BUILD: 1, WATER: 2, ROAD: 4, WALK: 8, GREEN: 16, WOOD: 32, PARKING: 64, FENCE: 128 };
export const CELL = 2;
const BUCKET = 16;
const tmp = [0, 0, 0];

export class World {
  readonly hx: number; readonly hz: number;
  readonly gw: number; readonly gh: number;
  readonly cells: Uint8Array;
  /** стоимость прохода для роботов, 0 — нельзя */
  readonly cost: Uint8Array;
  /** 1 — клетка связана с основной частью карты */
  readonly open: Uint8Array;
  readonly props: Prop[] = [];
  private readonly propCells = new Map<number, Prop[]>();
  private readonly buildCells = new Map<number, number[]>();
  private readonly spots: number[] = [];

  constructor(readonly map: MapData) {
    [this.hx, this.hz] = map.size;
    this.gw = Math.ceil((this.hx * 2) / CELL);
    this.gh = Math.ceil((this.hz * 2) / CELL);
    const n = this.gw * this.gh;
    this.cells = new Uint8Array(n);
    this.cost = new Uint8Array(n);
    this.open = new Uint8Array(n);
    this.raster();
    this.placeProps();
    this.buildCost();
    this.flood();
  }

  // ---------- растр ----------
  idx(x: number, z: number): number {
    const i = Math.floor((x + this.hx) / CELL), j = Math.floor((z + this.hz) / CELL);
    return i < 0 || j < 0 || i >= this.gw || j >= this.gh ? -1 : j * this.gw + i;
  }
  cx(i: number) { return ((i % this.gw) + 0.5) * CELL - this.hx; }
  cz(i: number) { return (Math.floor(i / this.gw) + 0.5) * CELL - this.hz; }
  at(x: number, z: number): number { const i = this.idx(x, z); return i < 0 ? 0 : this.cells[i]; }

  private fillPoly(p: Flat, bit: number, clear = 0) {
    let z0 = Infinity, z1 = -Infinity;
    for (let i = 1; i < p.length; i += 2) { z0 = Math.min(z0, p[i]); z1 = Math.max(z1, p[i]); }
    const j0 = Math.max(0, Math.floor((z0 + this.hz) / CELL)), j1 = Math.min(this.gh - 1, Math.floor((z1 + this.hz) / CELL));
    const xs: number[] = [];
    for (let j = j0; j <= j1; j++) {
      const z = (j + 0.5) * CELL - this.hz;
      xs.length = 0;
      for (let a = 0, b = p.length - 2; a < p.length; b = a, a += 2)
        if (p[a + 1] > z !== p[b + 1] > z) xs.push(p[a] + ((z - p[a + 1]) * (p[b] - p[a])) / (p[b + 1] - p[a + 1]));
      xs.sort((u, v) => u - v);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const i0 = Math.max(0, Math.ceil((xs[k] + this.hx) / CELL - 0.5)), i1 = Math.min(this.gw - 1, Math.floor((xs[k + 1] + this.hx) / CELL - 0.5));
        for (let i = i0; i <= i1; i++) this.cells[j * this.gw + i] = (this.cells[j * this.gw + i] & ~clear) | bit;
      }
    }
  }
  private strokeLine(p: Flat, half: number, bit: number) {
    for (let s = 0; s + 3 < p.length; s += 2) {
      const ax = p[s], az = p[s + 1], bx = p[s + 2], bz = p[s + 3];
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx) - half + this.hx) / CELL)), i1 = Math.min(this.gw - 1, Math.floor((Math.max(ax, bx) + half + this.hx) / CELL));
      const j0 = Math.max(0, Math.floor((Math.min(az, bz) - half + this.hz) / CELL)), j1 = Math.min(this.gh - 1, Math.floor((Math.max(az, bz) + half + this.hz) / CELL));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const c = j * this.gw + i;
        if (nearSeg(this.cx(c), this.cz(c), ax, az, bx, bz, tmp) <= half * half) this.cells[c] |= bit;
      }
    }
  }

  private raster() {
    const m = this.map;
    for (const a of m.areas) {
      if (a.k === 'parking') this.fillPoly(a.p, C.PARKING, C.GREEN | C.WOOD);
      else if (a.k === 'pitch') this.fillPoly(a.p, C.PARKING, C.WOOD | C.GREEN);
      else this.fillPoly(a.p, a.k === 'wood' ? C.WOOD | C.GREEN : C.GREEN);
    }
    for (const w of m.water) this.fillPoly(w, C.WATER);
    for (const r of m.roads) {
      if (!r.s) this.strokeLine(r.p, r.w / 2 + 3, C.WALK); // тротуар вдоль улицы
    }
    for (const r of m.roads) this.strokeLine(r.p, r.w / 2, C.ROAD);
    for (const p of m.paths) this.strokeLine(p.p, Math.max(1.2, p.w / 2), C.WALK);
    m.buildings.forEach((b, k) => {
      this.fillPoly(b.p, C.BUILD);
      for (const h of b.i ?? []) {
        // двор-колодец внутри дома
        for (let i = 0; i < this.cells.length; i++) if (this.cells[i] & C.BUILD && inPoly(this.cx(i), this.cz(i), h)) this.cells[i] &= ~C.BUILD;
      }
      let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
      for (let i = 0; i < b.p.length; i += 2) {
        x0 = Math.min(x0, b.p[i]); x1 = Math.max(x1, b.p[i]); z0 = Math.min(z0, b.p[i + 1]); z1 = Math.max(z1, b.p[i + 1]);
      }
      for (let i = Math.floor((x0 - 4) / BUCKET); i <= Math.floor((x1 + 4) / BUCKET); i++)
        for (let j = Math.floor((z0 - 4) / BUCKET); j <= Math.floor((z1 + 4) / BUCKET); j++) {
          const key = i * 4096 + j, l = this.buildCells.get(key);
          if (l) l.push(k); else this.buildCells.set(key, [k]);
        }
    });
  }

  // ---------- мелкие предметы ----------
  private addProp(kind: PropKind, x: number, z: number, a: number, r: number, size: number) {
    if (Math.abs(x) > this.hx - 1 || Math.abs(z) > this.hz - 1) return;
    const p: Prop = { id: this.props.length, kind, x, z, a, r, size, alive: true };
    this.props.push(p);
    const key = Math.floor(x / BUCKET) * 4096 + Math.floor(z / BUCKET), l = this.propCells.get(key);
    if (l) l.push(p); else this.propCells.set(key, [p]);
  }
  private freeAround(x: number, z: number, r: number, bits: number) {
    for (const [dx, dz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) if (this.at(x + dx, z + dz) & bits) return false;
    return true;
  }
  /** Место занято машиной или остановкой. */
  private crowded(x: number, z: number) {
    let hit = false;
    this.propsNear(x, z, 2, (p) => { if (p.kind === 'car' || p.kind === 'stop') hit = true; });
    return hit;
  }
  private placeProps() {
    const m = this.map, rnd = rng(77);
    for (let i = 0; i < m.trees.length; i += 2) this.addProp('tree', m.trees[i], m.trees[i + 1], rnd() * 6, 0.5, 0.8 + rnd() * 0.5);
    for (let i = 0; i < m.benches.length; i += 2) this.addProp('bench', m.benches[i], m.benches[i + 1], rnd() * 3, 0.8, 1);
    for (const s of m.stops ?? []) this.addProp('stop', s.x, s.z, Math.atan2(s.nz, s.nx) - Math.PI / 2, 1.5, 1);
    const cars = m.cars ?? [];
    for (let i = 0; i < cars.length; i += 3) this.addProp('car', cars[i], cars[i + 1], cars[i + 2], 1.45, 1);
    // заборы — звеньями по 3 м, с проёмами на дорожках и у ворот
    for (const f of m.fences) walkLine(f, 3, 1.5, (x, z, a) => {
      if (this.at(x, z) & (C.ROAD | C.WALK | C.BUILD)) return;
      for (let g = 0; g < m.gates.length; g += 2) if ((m.gates[g] - x) ** 2 + (m.gates[g + 1] - z) ** 2 < 12) return;
      this.addProp('fence', x, z, a, 1.2, 1);
      const i = this.idx(x, z);
      if (i >= 0) this.cells[i] |= C.FENCE;
    });
    // фонари вдоль улиц, скамейки вдоль дорожек: в OSM их почти нет, расставляем сами
    for (const r of m.roads) if (!r.s && r.w >= 7) {
      let k = 0;
      walkLine(r.p, 34, 10, (x, z, a) => {
        const s = k++ % 2 ? 1 : -1, d = (r.w / 2 + 1) * s, lx = x - Math.sin(a) * d, lz = z + Math.cos(a) * d;
        if (this.freeAround(lx, lz, 1, C.BUILD | C.ROAD | C.WATER) && !this.crowded(lx, lz)) this.addProp('lamp', lx, lz, a - (Math.PI / 2) * s, 0.35, 1);
      });
    }
    for (const p of m.paths) if (!p.x) walkLine(p.p, 46, 14 + rnd() * 20, (x, z, a) => {
      const d = p.w / 2 + 1, bx = x - Math.sin(a) * d, bz = z + Math.cos(a) * d;
      if (rnd() < 0.55 && this.freeAround(bx, bz, 1.5, C.BUILD | C.ROAD | C.WATER | C.PARKING)) this.addProp('bench', bx, bz, a, 0.8, 1);
    });
    // деревья во дворах
    for (let z = -this.hz + 5; z < this.hz; z += 9) for (let x = -this.hx + 5; x < this.hx; x += 9) {
      const tx = x + (rnd() - 0.5) * 7, tz = z + (rnd() - 0.5) * 7, c = this.at(tx, tz), roll = rnd();
      if (!this.freeAround(tx, tz, 3.4, C.BUILD) || !this.freeAround(tx, tz, 1.6, C.ROAD | C.WALK | C.WATER | C.PARKING | C.FENCE) || this.crowded(tx, tz)) continue;
      if (roll < (c & C.WOOD ? 0.85 : c & C.GREEN ? 0.45 : 0.3)) this.addProp('tree', tx, tz, rnd() * 6, 0.5, 0.75 + rnd() * 0.6);
    }
  }

  // ---------- проходимость для роботов ----------
  private buildCost() {
    const { gw, gh, cells, cost } = this;
    for (let j = 0; j < gh; j++) for (let i = 0; i < gw; i++) {
      const c = j * gw + i, v = cells[c];
      let blocked = i < 2 || j < 2 || i > gw - 3 || j > gh - 3 || !!(v & C.BUILD) || !!(v & C.FENCE) || (!!(v & C.WATER) && !(v & (C.ROAD | C.WALK)));
      if (!blocked) blocked = !!((cells[c - 1] | cells[c + 1] | cells[c - gw] | cells[c + gw]) & C.BUILD);
      cost[c] = blocked ? 0 : v & C.ROAD ? (v & C.WALK ? 3 : 6) : v & C.WALK ? 1 : 2;
    }
    for (const p of this.props) if (p.kind !== 'fence') { const i = this.idx(p.x, p.z); if (i >= 0 && cost[i]) cost[i] += 4; }
  }
  private flood() {
    // самая большая связная область: в ней живут роботы
    const n = this.cost.length, label = new Int32Array(n), stack: number[] = [];
    let best = 0, bestN = 0, id = 0;
    for (let s = 0; s < n; s++) {
      if (!this.cost[s] || label[s]) continue;
      id++; let cnt = 0; label[s] = id; stack.push(s);
      while (stack.length) {
        const c = stack.pop()!; cnt++;
        for (const d of [1, -1, this.gw, -this.gw]) if (this.cost[c + d] && !label[c + d]) { label[c + d] = id; stack.push(c + d); }
      }
      if (cnt > bestN) { bestN = cnt; best = id; }
    }
    for (let i = 0; i < n; i++) if (label[i] === best && best) { this.open[i] = 1; if (this.cost[i] <= 2) this.spots.push(i); }
  }
  walkable(x: number, z: number) { const i = this.idx(x, z); return i >= 0 && this.cost[i] > 0; }
  /** Случайная точка на тротуаре или во дворе на расстоянии от rMin до rMax. */
  randomSpot(rnd: () => number, x: number, z: number, rMin: number, rMax: number): [number, number] | null {
    for (let k = 0; k < 40; k++) {
      const a = rnd() * Math.PI * 2, d = Math.sqrt(rMin * rMin + rnd() * (rMax * rMax - rMin * rMin));
      const i = this.idx(x + Math.cos(a) * d, z + Math.sin(a) * d);
      if (i >= 0 && this.open[i] && (this.cost[i] === 1 || (this.cost[i] === 2 && k > 6))) return [this.cx(i), this.cz(i)];
    }
    if (!this.spots.length || rMax < 1000) return null;
    const i = this.spots[Math.floor(rnd() * this.spots.length)];
    return [this.cx(i), this.cz(i)];
  }

  // ---------- столкновения ----------
  buildingsNear(x: number, z: number): number[] {
    return this.buildCells.get(Math.floor(x / BUCKET) * 4096 + Math.floor(z / BUCKET)) ?? [];
  }
  /** Выталкивает круг из домов. Результат в out; true — было касание. */
  resolve(x: number, z: number, r: number, out: number[]): boolean {
    let hit = false;
    for (let it = 0; it < 3; it++) {
      let moved = false;
      for (const k of this.buildingsNear(x, z)) {
        const b = this.map.buildings[k];
        let bd = Infinity, bx = 0, bz = 0;
        for (const ring of b.i ? [b.p, ...b.i] : [b.p])
          for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
            const d = nearSeg(x, z, ring[j], ring[j + 1], ring[i], ring[i + 1], tmp);
            if (d < bd) { bd = d; bx = tmp[0]; bz = tmp[1]; }
          }
        const ins = inPoly(x, z, b.p) && !(b.i?.some((h) => inPoly(x, z, h)));
        if (!ins && bd >= r * r) continue;
        const d = Math.sqrt(bd) || 1e-4, s = ins ? -1 : 1, push = ins ? d + r : r - d;
        x += ((x - bx) / d) * s * push; z += ((z - bz) / d) * s * push;
        moved = hit = true;
      }
      if (!moved) break;
    }
    out[0] = x; out[1] = z;
    return hit;
  }
  /** Расстояние до первой стены по лучу (или max). */
  raycast(x: number, z: number, a: number, max: number, minLevels = 0): number {
    const dx = Math.cos(a), dz = Math.sin(a);
    let best = max;
    const seen = new Set<number>();
    for (let t = 0; t <= best + BUCKET / 2; t += BUCKET / 2)
      for (const k of this.buildingsNear(x + dx * t, z + dz * t)) {
        if (seen.has(k) || this.map.buildings[k].l < minLevels) continue;
        seen.add(k);
        const p = this.map.buildings[k].p;
        for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
          const ex = p[i] - p[j], ez = p[i + 1] - p[j + 1], den = dx * ez - dz * ex;
          if (Math.abs(den) < 1e-9) continue;
          const wx = p[j] - x, wz = p[j + 1] - z;
          const tt = (wx * ez - wz * ex) / den, u = (wx * dz - wz * dx) / den;
          if (tt >= 0 && tt < best && u >= 0 && u <= 1) best = tt;
        }
      }
    return best;
  }
  /** Вода без моста и край карты. */
  forbidden(x: number, z: number): boolean {
    if (Math.abs(x) > this.hx - 4 || Math.abs(z) > this.hz - 4) return true;
    const c = this.at(x, z);
    return !!(c & C.WATER) && !(c & (C.ROAD | C.WALK));
  }
  propsNear(x: number, z: number, r: number, fn: (p: Prop) => void) {
    for (let i = Math.floor((x - r - 1) / BUCKET); i <= Math.floor((x + r + 1) / BUCKET); i++)
      for (let j = Math.floor((z - r - 1) / BUCKET); j <= Math.floor((z + r + 1) / BUCKET); j++) {
        const l = this.propCells.get(i * 4096 + j);
        if (l) for (const p of l) if (p.alive && (p.x - x) ** 2 + (p.z - z) ** 2 < (p.r + r) ** 2) fn(p);
      }
  }
  /** Все предметы в прямоугольнике, включая сломанные. */
  propsIn(x0: number, z0: number, x1: number, z1: number, fn: (p: Prop) => void) {
    for (let i = Math.floor(x0 / BUCKET); i <= Math.floor(x1 / BUCKET); i++)
      for (let j = Math.floor(z0 / BUCKET); j <= Math.floor(z1 / BUCKET); j++) {
        const l = this.propCells.get(i * 4096 + j);
        if (l) for (const p of l) fn(p);
      }
  }
  breakProp(p: Prop) {
    p.alive = false;
    const i = this.idx(p.x, p.z);
    if (i < 0) return;
    if (p.kind === 'fence') { this.cells[i] &= ~C.FENCE; this.cost[i] = 2; } else if (this.cost[i] > 4) this.cost[i] -= 4;
  }
  restoreProps() {
    for (const p of this.props) p.alive = true;
    for (const p of this.props) if (p.kind === 'fence') { const i = this.idx(p.x, p.z); if (i >= 0) this.cells[i] |= C.FENCE; }
    this.buildCost();
  }
  /** Ближайшая улица с названием. */
  streetAt(x: number, z: number, max = 45): string {
    let best = max * max, name = '';
    for (const r of this.map.roads) if (r.n)
      for (let i = 0; i + 3 < r.p.length; i += 2) {
        const d = nearSeg(x, z, r.p[i], r.p[i + 1], r.p[i + 2], r.p[i + 3], tmp);
        if (d < best) { best = d; name = r.n; }
      }
    return name;
  }
}

/** Пустая площадка для проверки механики: ?map=test */
export function testMap(): MapData {
  const box = (x: number, z: number, w: number, h: number): Flat => [x, z, x + w, z, x + w, z + h, x, z + h];
  const fences: Flat[] = [[-60, 40, -20, 40], [30, -50, 30, -20]];
  return {
    meta: { source: 'полигон', date: '', lat0: 0, lon0: 0 }, size: [130, 130],
    buildings: [{ p: box(-70, -60, 50, 14), l: 9 }, { p: box(50, 20, 14, 60), l: 5 }],
    roads: [{ p: [-140, 0, 140, 0], w: 10, n: 'Полигон' }],
    paths: [{ p: [-100, 20, 40, 20, 40, 100], w: 2.2 }, { p: [-100, -30, 100, -30], w: 2.2 }],
    areas: [{ k: 'grass', p: box(-110, 45, 90, 60) }], water: [box(-20, 60, 30, 25)], streams: [], fences,
    trees: [], benches: [], gates: [], signs: [],
  };
}
