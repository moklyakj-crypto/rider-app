import { inPoly } from './sim/geom';
import type { World } from './sim/world';

export interface Sign { x: number; z: number; a: number; w: number; d: number; text: string; color: string; font: string; nx: number; nz: number; row: number; brand?: string }

const COLORS: Record<string, string> = {
  food: '#2c8a4b', cafe: '#cf5a16', drink: '#8c2438', med: '#16806f', beauty: '#b23a7d', wear: '#6a4aa8', tech: '#1f63b5', home: '#8a5a1c', post: '#4b3fb0', misc: '#4a5568', mall: '#1f7a45',
};
const FACE = '"Arial Narrow", Arial, sans-serif';
interface Edge { ax: number; az: number; ux: number; uz: number; L: number; taken: [number, number, number][] }

/**
 * Развешивает вывески: каждая идёт на ближайшую к точке OSM свободную стену своего дома,
 * соседние сдвигаются вдоль стены и не накладываются. Кому стены не хватило (арендаторы внутри ТЦ), тот попадает на крышу. size — высота букв в метрах, rows — сколько рядов друг над другом допустимо на стене.
 */
export function placeSigns(world: World, size: number, rows = 1) {
  const { buildings, signs } = world.map;
  const ruler = document.createElement('canvas').getContext('2d')!;
  ruler.font = `700 100px ${FACE}`;
  const font = `700 ${size}px ${FACE}`, d = size * 1.45;
  const onHouse = new Map<number, Sign[]>(), onRoof = new Map<number, Sign[]>(), titles = new Map<number, string>(), stands: Sign[] = [];
  const edges = new Map<number, Edge[]>();
  const put: { b: number; t: string; x: number; z: number }[] = [];

  const edgesOf = (k: number) => {
    let l = edges.get(k);
    if (l) return l;
    l = [];
    const p = buildings[k].p;
    for (let i = 0; i < p.length; i += 2) {
      const j = (i + 2) % p.length, dx = p[j] - p[i], dz = p[j + 1] - p[i + 1], L = Math.hypot(dx, dz);
      if (L > 4) l.push({ ax: p[i], az: p[i + 1], ux: dx / L, uz: dz / L, L, taken: [] });
    }
    edges.set(k, l);
    return l;
  };
  const dist = (k: number, x: number, z: number) => {
    let best = Infinity;
    for (const e of edgesOf(k)) {
      const t = Math.max(0, Math.min(e.L, (x - e.ax) * e.ux + (z - e.az) * e.uz));
      best = Math.min(best, Math.hypot(e.ax + e.ux * t - x, e.az + e.uz * t - z));
    }
    return best;
  };
  const insideAny = (x: number, z: number) => world.buildingsNear(x, z).some((k) => inPoly(x, z, buildings[k].p));

  const boxes = new Map<number, [number, number, number, number][]>(); // занятые места крыши: центр и полуразмеры
  const roof = (k: number, sx: number, sz: number, w: number, text: string, color: string, loose = false): boolean => {
    const p = buildings[k].p, long = edgesOf(k).reduce<Edge | null>((a, b) => (a && a.L > b.L ? a : b), null);
    let a = long ? Math.atan2(long.uz, long.ux) : 0;
    if (a > Math.PI / 2 - 0.01) a -= Math.PI; else if (a <= -Math.PI / 2 - 0.01) a += Math.PI;
    if (Math.abs(a) > Math.PI / 4) a -= Math.sign(a) * (Math.PI / 2); // текст ближе к горизонтали
    const c = Math.cos(a), n = Math.sin(a), hw = w / 2, hd = d / 2;
    let used = boxes.get(k);
    if (!used) {
      let cx = 0, cz = 0;
      for (let i = 0; i < p.length; i += 2) { cx += p[i] / (p.length / 2); cz += p[i + 1] / (p.length / 2); }
      const title = titles.get(k);
      used = title ? [[cx, cz, title.length * 1.82 + 3, 6.5]] : buildings[k].n ? [[cx, cz, 6, 3.5]] : [];
      boxes.set(k, used);
    }
    let best = 45, at: [number, number] | null = null;
    for (let i = -45; i <= 45; i += 1.5) for (let j = -45; j <= 45; j += 1.5) {
      const far = Math.hypot(i, j * 1.5);
      if (far >= best) continue;
      const x = sx + i * c - j * n, z = sz + i * n + j * c;
      if (used.some(([ux, uz, uw, ud]) => Math.abs((ux - x) * c + (uz - z) * n) < uw + hw + 0.4 && Math.abs((uz - z) * c - (ux - x) * n) < ud + hd + 0.4)) continue;
      if (!loose && ![-1, 0, 1].every((q) => [-1, 1].every((r) => inPoly(x + q * (hw + 1) * c - r * (hd + 1) * n, z + q * (hw + 1) * n + r * (hd + 1) * c, p)))) continue;
      best = far; at = [x, z];
    }
    if (!at) return false;
    used.push([at[0], at[1], hw, hd]);
    const sign = { x: at[0], z: at[1], a, w, d, text, color, font, nx: 0, nz: 0, row: 0 }, l = onRoof.get(k);
    if (l) l.push(sign); else onRoof.set(k, [sign]);
    return true;
  };

  // сначала торговые центры, потом названия, потом безымянные «Продукты» и «Цветы»
  const order = [...signs].sort((a, b) => (b.own ?? 0) - (a.own ?? 0) || (b.brand ? 1 : 0) - (a.brand ? 1 : 0) || (a.g ?? 0) - (b.g ?? 0));
  for (const s of order) {
    let host = -1, near = 30;
    for (let k = 0; k < buildings.length; k++) {
      if (inPoly(s.x, s.z, buildings[k].p)) { host = k; break; }
      const p = buildings[k].p;
      if (Math.abs(p[0] - s.x) > 260 || Math.abs(p[1] - s.z) > 260) continue;
      const q = dist(k, s.x, s.z);
      if (q < near) { near = q; host = k; }
    }
    const w = s.brand ? size * 9.6 : (ruler.measureText(s.t).width / 100) * size + 1.3, color = COLORS[s.c] ?? COLORS.misc;
    if (host >= 0 && s.own && s.c === 'mall') titles.set(host, s.t);
    if (host >= 0 && put.some((o) => o.b === host && o.t === s.t && Math.hypot(o.x - s.x, o.z - s.z) < 40)) continue;
    let best = Infinity, at: { e: Edge; t: number; row: number } | null = null;
    if (host >= 0) for (const e of edgesOf(host)) {
      if (e.L < w) continue;
      const want = (s.x - e.ax) * e.ux + (s.z - e.az) * e.uz;
      for (let row = 0; row < Math.min(rows, Math.max(1, Math.floor(buildings[host].l))); row++) for (let t = w / 2; t <= e.L - w / 2; t += 0.5) {
        const x = e.ax + e.ux * t, z = e.az + e.uz * t, cost = Math.hypot(x - s.x, z - s.z) + Math.abs(t - want) * 0.3 + row * 14;
        if (cost >= best || e.taken.some(([a, b, r]) => r === row && t + w / 2 + 0.4 > a && t - w / 2 - 0.4 < b)) continue;
        // снаружи должно быть свободно, а не стена соседнего корпуса
        if ([-w / 2, 0, w / 2].some((q) => insideAny(x + e.ux * q * 0.9 + e.uz * 1.5, z + e.uz * q * 0.9 - e.ux * 1.5))) continue;
        best = cost; at = { e, t, row };
      }
    }
    if (at) {
      const { e, t, row } = at;
      e.taken.push([t - w / 2, t + w / 2, row]);
      let a = Math.atan2(e.uz, e.ux);
      if (a > Math.PI / 2 - 0.01) a -= Math.PI; else if (a <= -Math.PI / 2 - 0.01) a += Math.PI;
      const sign = { x: e.ax + e.ux * t + e.uz * (d / 2), z: e.az + e.uz * t - e.ux * (d / 2), a, w, d, text: s.t, color, font, nx: e.uz, nz: -e.ux, row, brand: s.brand };
      const l = onHouse.get(host);
      if (l) l.push(sign); else onHouse.set(host, [sign]);
      put.push({ b: host, t: s.t, x: s.x, z: s.z });
    } else if (host >= 0 && (roof(host, s.x, s.z, w, s.t, color) || roof(host, s.x, s.z, w, s.t, color, true))) { // ларьку вывеска может быть шире крыши
      put.push({ b: host, t: s.t, x: s.x, z: s.z });
    } else if (!insideAny(s.x, s.z)) stands.push({ x: s.x, z: s.z, a: 0, w, d, text: s.t, color, font, nx: 0, nz: 1, row: 0 });
  }
  return { onHouse, onRoof, titles, stands };
}
