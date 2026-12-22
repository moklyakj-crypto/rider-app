import { CELL, type World } from './world';

/** Сколько метров от a к b можно проехать по прямой. */
export function sightClear(w: World, ax: number, az: number, bx: number, bz: number, max: number): number {
  const L = Math.hypot(bx - ax, bz - az), n = Math.ceil(L / (CELL * 0.6));
  for (let i = 1; i <= n; i++) if (!w.walkable(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return ((i - 1) / n) * L;
  return max;
}

const MAX_NODES = 5000;
let g: Float32Array, from: Int32Array, mark: Uint32Array, run = 0;

/** A* по растру: тротуары дешёвые, проезжая часть дорогая. Возвращает точки [x, z, ...]. */
export function findPath(w: World, ax: number, az: number, bx: number, bz: number): number[] {
  const n = w.cost.length, s = w.idx(ax, az), e = w.idx(bx, bz);
  if (s < 0 || e < 0 || !w.cost[e]) return [];
  if (!g || g.length !== n) { g = new Float32Array(n); from = new Int32Array(n); mark = new Uint32Array(n); run = 0; }
  run += 2; // mark: run — открыта, run + 1 — закрыта
  const ex = e % w.gw, ez = Math.floor(e / w.gw);
  const h = (c: number) => { const x = Math.abs((c % w.gw) - ex), z = Math.abs(Math.floor(c / w.gw) - ez); return Math.max(x, z) + 0.414 * Math.min(x, z); };
  const heap: number[] = [], key: number[] = [];
  const push = (c: number, k: number) => {
    let i = heap.length; heap.push(c); key.push(k);
    while (i) { const p = (i - 1) >> 1; if (key[p] <= k) break; heap[i] = heap[p]; key[i] = key[p]; i = p; }
    heap[i] = c; key[i] = k;
  };
  const pop = () => {
    const top = heap[0], c = heap.pop()!, k = key.pop()!, L = heap.length;
    if (L) {
      let i = 0;
      for (;;) {
        let j = i * 2 + 1;
        if (j >= L) break;
        if (j + 1 < L && key[j + 1] < key[j]) j++;
        if (key[j] >= k) break;
        heap[i] = heap[j]; key[i] = key[j]; i = j;
      }
      heap[i] = c; key[i] = k;
    }
    return top;
  };
  g[s] = 0; from[s] = -1; mark[s] = run; push(s, h(s));
  let seen = 0;
  while (heap.length && seen++ < MAX_NODES) {
    const c = pop();
    if (c === e) {
      const cells: number[] = [];
      for (let k = e; k >= 0; k = from[k]) cells.push(k);
      cells.reverse();
      // спрямляем: оставляем только нужные повороты
      const out: number[] = [];
      let i = 0;
      while (i < cells.length - 1) {
        let j = Math.min(cells.length - 1, i + 7);
        while (j > i + 1 && sightClear(w, w.cx(cells[i]), w.cz(cells[i]), w.cx(cells[j]), w.cz(cells[j]), 1e9) < 1e9) j--;
        out.push(w.cx(cells[j]), w.cz(cells[j])); i = j;
      }
      return out;
    }
    if (mark[c] === run + 1) continue;
    mark[c] = run + 1;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const m = c + dz * w.gw + dx, cost = w.cost[m];
      if (!cost || mark[m] === run + 1) continue;
      if (dx && dz && (!w.cost[c + dx] || !w.cost[c + dz * w.gw])) continue;
      const ng = g[c] + cost * (dx && dz ? 1.414 : 1);
      if (mark[m] === run && ng >= g[m]) continue;
      mark[m] = run; g[m] = ng; from[m] = c; push(m, ng + h(m));
    }
  }
  return [];
}
