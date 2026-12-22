import { clamp } from './geom';
import type { World } from './world';

export const BUS = { half: 6, wide: 1.3, cruise: 9 };
export interface Bus { id: number; route: string; s: number; v: number; x: number; z: number; a: number; wait: number; next: number; horn: number }

/** Замкнутая трасса с отметками остановок. */
export class BusLine {
  readonly length: number;
  readonly stops: number[] = [];
  private at: number[] = [0];
  constructor(world: World) {
    const p = (this.p = world.map.bus ?? []);
    for (let i = 0; i < p.length; i += 2) { const j = (i + 2) % p.length; this.at.push(this.at[i / 2] + Math.hypot(p[j] - p[i], p[j + 1] - p[i + 1])); }
    this.length = this.at[this.at.length - 1];
    for (const q of world.map.stops ?? []) {
      let best = Infinity, s = 0;
      for (let t = 0; t < this.length; t += 1) { this.point(t, tmp); const d = (tmp[0] - q.x) ** 2 + (tmp[1] - q.z) ** 2; if (d < best) { best = d; s = t; } }
      this.stops.push(s);
    }
    this.stops.sort((a, b) => a - b);
  }
  private readonly p: number[];
  point(s: number, out: number[]) {
    const { at, p } = this; s = ((s % this.length) + this.length) % this.length;
    let lo = 0, hi = at.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m] <= s) lo = m; else hi = m; }
    const j = (lo * 2 + 2) % p.length, t = (s - at[lo]) / (at[lo + 1] - at[lo] || 1);
    out[0] = p[lo * 2] + (p[j] - p[lo * 2]) * t; out[1] = p[lo * 2 + 1] + (p[j + 1] - p[lo * 2 + 1]) * t;
  }
  /** Ставит автобус на трассу: обе оси на линии. */
  pose(b: Bus) {
    this.point(b.s + 3.6, tmp); const fx = tmp[0], fz = tmp[1]; this.point(b.s - 3.6, tmp);
    b.x = (fx + tmp[0]) / 2; b.z = (fz + tmp[1]) / 2; b.a = Math.atan2(fz - tmp[1], fx - tmp[0]);
  }
  ahead(from: number, to: number) { return (((to - from) % this.length) + this.length) % this.length; }
}
const tmp = [0, 0];

/** Точка в осях автобуса: [вдоль, поперёк]. */
export const inBus = (b: Bus, x: number, z: number): [number, number] => {
  const c = Math.cos(b.a), s = Math.sin(b.a), dx = x - b.x, dz = z - b.z;
  return [dx * c + dz * s, dz * c - dx * s];
};
/** Выталкивает круг из кузова. */
export function pushOut(b: Bus, x: number, z: number, r: number, out: number[]): boolean {
  let [u, v] = inBus(b, x, z);
  if (Math.abs(u) > BUS.half + r || Math.abs(v) > BUS.wide + r) return false;
  const cu = clamp(u, -BUS.half, BUS.half), cv = clamp(v, -BUS.wide, BUS.wide), du = u - cu, dv = v - cv, d = Math.hypot(du, dv);
  if (d >= r) return false;
  if (d > 1e-6) { u = cu + (du / d) * r; v = cv + (dv / d) * r; }
  else if (BUS.half - Math.abs(u) < BUS.wide - Math.abs(v)) u = Math.sign(u || 1) * (BUS.half + r); else v = Math.sign(v || 1) * (BUS.wide + r);
  const c = Math.cos(b.a), s = Math.sin(b.a);
  out[0] = b.x + u * c - v * s; out[1] = b.z + u * s + v * c;
  return true;
}
/** Где луч входит в кузов, или max. */
export function rayBus(b: Bus, x: number, z: number, dx: number, dz: number, max: number): number {
  const [u, v] = inBus(b, x, z), c = Math.cos(b.a), s = Math.sin(b.a), du = dx * c + dz * s, dv = dz * c - dx * s;
  let t0 = 0, t1 = max;
  for (const [p, d, h] of [[u, du, BUS.half], [v, dv, BUS.wide]]) {
    if (Math.abs(d) < 1e-9) { if (Math.abs(p) > h) return max; continue; }
    const a = (-h - p) / d, e = (h - p) / d; t0 = Math.max(t0, Math.min(a, e)); t1 = Math.min(t1, Math.max(a, e));
  }
  return t0 <= t1 ? t0 : max;
}
