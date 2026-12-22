export type Flat = number[]; // [x0, z0, x1, z1, ...] в метрах; x — восток, z — юг

export const TAU = Math.PI * 2;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const wrap = (a: number) => {
  a = (a + Math.PI) % TAU;
  return (a < 0 ? a + TAU : a) - Math.PI;
};
export const turnTo = (a: number, to: number, max: number) => a + clamp(wrap(to - a), -max, max);

export function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function inPoly(x: number, z: number, p: Flat): boolean {
  let c = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const zi = p[i + 1], zj = p[j + 1];
    if (zi > z !== zj > z && x < ((p[j] - p[i]) * (z - zi)) / (zj - zi) + p[i]) c = !c;
  }
  return c;
}

/** Ближайшая точка отрезка: пишет в out [x, z, t], возвращает квадрат расстояния. */
export function nearSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number, out: number[]): number {
  const dx = bx - ax, dz = bz - az;
  const L = dx * dx + dz * dz;
  const t = L ? clamp(((px - ax) * dx + (pz - az) * dz) / L, 0, 1) : 0;
  out[0] = ax + dx * t; out[1] = az + dz * t; out[2] = t;
  return (px - out[0]) ** 2 + (pz - out[1]) ** 2;
}

/** Шаг по ломаной через равные промежутки. */
export function walkLine(p: Flat, step: number, start: number, fn: (x: number, z: number, a: number) => void) {
  let left = start;
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], L = Math.hypot(dx, dz);
    if (!L) continue;
    const a = Math.atan2(dz, dx);
    while (left < L) { fn(p[i] + (dx * left) / L, p[i + 1] + (dz * left) / L, a); left += step; }
    left -= L;
  }
}
