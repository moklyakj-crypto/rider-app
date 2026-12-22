import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { FLOOR, Ground, PAL, TILE } from '../ground';
import { inPoly, wrap } from '../sim/geom';
import type { Prop, PropKind, World } from '../sim/world';
import { placeSigns, type Sign } from '../signs';
import { dodoFront, dodoMark } from '../dodo';
import { carColor } from '../fx';
import { box, cyl, merge, part, slab } from './parts';

const CHUNK = 128;
const WALLS = ['#f1e6d2', '#dbe6ec', '#f6dcb6', '#dfe9cf', '#eccdb8', '#cfdbe8', '#f3eee2'];
const ROOFS = ['#7f858f', '#8c867e', '#788289', '#8f867f'];
const FACE = '"Arial Narrow", Arial, sans-serif';

/** Фасад панельного дома 4 окна на 4 этажа, повторяется по стене. */
function facade(): THREE.Texture {
  const cv = document.createElement('canvas'); cv.width = cv.height = 512;
  const c = cv.getContext('2d')!;
  c.fillStyle = '#fff'; c.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
    const X = x * 128, Y = y * 128, v = (x * 7 + y * 5) % 6;
    c.strokeStyle = '#c9c5ba'; c.lineWidth = 4; c.strokeRect(X, Y, 128, 128);
    if (x === 2) { // лоджия
      c.fillStyle = '#e6e2d8'; c.fillRect(X + 10, Y + 18, 108, 98);
      c.fillStyle = v % 2 ? '#7f9bb3' : '#93abc0'; c.fillRect(X + 15, Y + 23, 98, 46);
      c.fillStyle = '#f7f5ef'; for (let i = 1; i < 4; i++) c.fillRect(X + 13 + i * 24, Y + 23, 4, 46);
      c.fillStyle = v % 3 ? '#c7d0cf' : '#d9b48e'; c.fillRect(X + 12, Y + 72, 104, 42);
    } else {
      c.fillStyle = '#fbfaf6'; c.fillRect(X + 28, Y + 28, 74, 66);
      c.fillStyle = v === 0 ? '#ffe3a1' : v % 2 ? '#5f7f9e' : '#6f8dab'; c.fillRect(X + 33, Y + 33, 64, 56);
      c.fillStyle = 'rgba(255,255,255,.28)'; c.beginPath(); c.moveTo(X + 33, Y + 89); c.lineTo(X + 65, Y + 33); c.lineTo(X + 83, Y + 33); c.lineTo(X + 51, Y + 89); c.fill();
      c.fillStyle = '#fbfaf6'; c.fillRect(X + 70, Y + 33, 5, 56);
      c.fillStyle = '#c9c5ba'; c.fillRect(X + 26, Y + 94, 78, 6);
    }
  }
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

class Mesher {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = [];
  private c = new THREE.Color();
  quad(a: number[], b: number[], c: number[], d: number[], n: number[], uv: number[], color: string) {
    this.c.set(color);
    for (const [p, u] of [[a, 0], [b, 2], [c, 4], [a, 0], [c, 4], [d, 6]] as [number[], number][]) {
      this.pos.push(p[0], p[1], p[2]); this.nor.push(n[0], n[1], n[2]); this.uv.push(uv[u], uv[u + 1]); this.col.push(this.c.r, this.c.g, this.c.b);
    }
  }
  tri(p: number[][], n: number[], uv: number[], color: string) {
    this.c.set(color);
    for (const q of p) { this.pos.push(...q); this.nor.push(...n); this.uv.push(uv[0], uv[1]); this.col.push(this.c.r, this.c.g, this.c.b); }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    return g;
  }
}

/** Все надписи города на одной большой картинке. */
class Atlas {
  readonly cv = document.createElement('canvas');
  private c: CanvasRenderingContext2D; private x = 2; private y = 2;
  private seen = new Map<string, number[]>();
  constructor(readonly w: number, readonly h: number, private row: number) { this.cv.width = w; this.cv.height = h; this.c = this.cv.getContext('2d')!; }
  /** Возвращает [u0, v0, u1, v1]. */
  add(text: string, color: string, ratio: number): number[] | null {
    const key = text + color + ratio.toFixed(2), old = this.seen.get(key);
    if (old) return old;
    const h = this.row, w = Math.min(this.w - 4, Math.round(h * ratio)), c = this.c;
    if (this.x + w + 2 > this.w) { this.x = 2; this.y += h + 4; }
    if (this.y + h + 2 > this.h) return null;
    const { x, y } = this;
    c.fillStyle = '#fff'; c.fillRect(x, y, w, h);
    c.fillStyle = color; c.fillRect(x + 3, y + 3, w - 6, h - 6);
    c.fillStyle = '#fff'; c.font = `700 ${Math.round(h * 0.66)}px ${FACE}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(text, x + w / 2, y + h / 2 + 1, w - 12);
    this.x += w + 4;
    const r = [x / this.w, 1 - (y + h) / this.h, (x + w) / this.w, 1 - y / this.h];
    this.seen.set(key, r);
    return r;
  }
}

const PROP_GEO: Record<PropKind, () => THREE.BufferGeometry> = {
  tree: () => merge([
    cyl(0.16, 0.26, 2.6, 5, '#6b4a2c', 0, 1.3, 0),
    part(new THREE.IcosahedronGeometry(2.1, 0), '#5f8c42', [0, 3.6, 0], [0.4, 0.3, 0], [1, 0.95, 1]),
    part(new THREE.IcosahedronGeometry(1.55, 0), '#76a552', [0.35, 5, 0.2], [0.2, 1, 0.4]),
    part(new THREE.IcosahedronGeometry(0.95, 0), '#93bf68', [0.1, 6.2, 0], [1, 0.2, 0]),
  ]),
  bench: () => merge([box(1.9, 0.09, 0.5, '#a8703a', 0, 0.5, -0.05), box(1.9, 0.45, 0.08, '#8f5c2c', 0, 0.85, 0.26), box(0.1, 0.5, 0.45, '#3c4048', -0.75, 0.25, 0), box(0.1, 0.5, 0.45, '#3c4048', 0.75, 0.25, 0)]),
  fence: () => merge([box(3, 0.09, 0.08, '#f0c94a', 0, 0.95, 0), box(3, 0.09, 0.08, '#4d9a63', 0, 0.35, 0), ...[-1.45, -0.87, -0.29, 0.29, 0.87].map((x) => box(0.09, 1.1, 0.09, x < -1 ? '#4d9a63' : '#f0c94a', x, 0.55, 0))]),
  car: () => merge([ // длиной вдоль x; белый кузов красится цветом машины
    box(4.3, 0.62, 1.78, '#ffffff', 0, 0.68, 0), slab([[-1.55, 0], [-1.15, 0.62], [0.55, 0.62], [1.2, 0]], 1.62, '#2a3744', 0.98), box(1.75, 0.08, 1.56, '#ffffff', -0.3, 1.63, 0),
    ...[-1.35, 1.35].flatMap((x) => [cyl(0.34, 0.34, 1.84, 10, '#1b1d21', x, 0.34, 0, [Math.PI / 2, 0, 0]), cyl(0.18, 0.18, 1.88, 8, '#aeb4bb', x, 0.34, 0, [Math.PI / 2, 0, 0])]),
    ...[-0.62, 0.62].flatMap((z) => [box(0.06, 0.16, 0.36, '#fff3c9', 2.15, 0.78, z), box(0.06, 0.18, 0.34, '#c3271f', -2.15, 0.8, z)]),
    box(0.05, 0.13, 0.55, '#dfe3e8', 2.17, 0.5, 0), box(0.05, 0.13, 0.55, '#dfe3e8', -2.17, 0.55, 0)]),
  stop: () => merge([ // открытая сторона смотрит на +z
    box(4.4, 0.12, 1.7, '#3a4552', 0, 2.55, 0), box(4.2, 2.1, 0.05, '#a9c6d4', 0, 1.4, -0.72), box(0.05, 2.1, 1.1, '#a9c6d4', -2.1, 1.4, -0.2),
    ...[-2.1, 2.1].flatMap((x) => [box(0.1, 2.5, 0.1, '#3a4552', x, 1.25, -0.72), box(0.1, 2.5, 0.1, '#3a4552', x, 1.25, 0.6)]), box(2.6, 0.1, 0.42, '#9c6b3a', -0.3, 0.5, -0.42), box(2.4, 0.45, 0.08, '#3a4552', -0.3, 0.24, -0.42)]),
  lamp: () => merge([cyl(0.1, 0.17, 8, 5, '#7d848f', 0, 4, 0), box(1.7, 0.1, 0.1, '#7d848f', 0.8, 8, 0), box(0.75, 0.14, 0.32, '#fff6cf', 1.6, 7.93, 0)]),
};

const merge2 = (a: THREE.BufferGeometry, b: THREE.BufferGeometry) => mergeGeometries([a, b])!;
const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), Q2 = new THREE.Quaternion(), S = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), AX = new THREE.Vector3(), C = new THREE.Color();
interface Slot { mesh: THREE.InstancedMesh; i: number }

export class City {
  readonly group = new THREE.Group();
  private tiles = new Map<string, { mesh: THREE.Mesh; tex: THREE.Texture }>();
  private tileGeo = new THREE.PlaneGeometry(TILE, TILE).rotateX(-Math.PI / 2);
  private far: { o: THREE.Object3D; x: number; z: number }[] = [];
  private slots: Slot[] = [];
  private falling = new Map<number, { p: Prop; a: number; t: number }>();
  private thin = new Map<number, number>();
  private labels: { m: THREE.Mesh; a: number }[] = [];
  private boards = new Map<number, THREE.Mesh>();
  tilePx = 1024;

  constructor(private world: World, readonly ground: Ground) {
    this.makeGround(); this.makeHouses(); this.makeSigns(); this.makeProps(); this.makePorches(); this.makeStops(); this.makeLabels();
  }

  // ---------- земля ----------
  private flat(map: THREE.Texture | null, color: string, order: number) {
    // плоские слои рисуются по порядку и не спорят по глубине
    const m = new THREE.MeshLambertMaterial({ map, color, depthWrite: false });
    m.userData.order = order;
    return m;
  }
  private makeGround() {
    const { hx, hz } = this.world;
    const out = new THREE.Mesh(new THREE.PlaneGeometry(3000, 3000).rotateX(-Math.PI / 2), this.flat(null, PAL.yard, 0));
    out.renderOrder = -10; out.receiveShadow = true; this.group.add(out);
    const t = new THREE.CanvasTexture(this.ground.overview(1.25, false)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    const base = new THREE.Mesh(new THREE.PlaneGeometry(hx * 2, hz * 2).rotateX(-Math.PI / 2), this.flat(t, '#fff', 1));
    base.renderOrder = -9; base.receiveShadow = true; this.group.add(base);
  }
  /** Подробное покрытие рядом с танком: по одному квадрату за кадр. */
  private stream(x: number, z: number) {
    const ci = Math.floor(x / TILE), cj = Math.floor(z / TILE), R = 2;
    let todo: { i: number; j: number; d: number } | null = null;
    for (let i = ci - R; i <= ci + R; i++) for (let j = cj - R; j <= cj + R; j++) {
      const d = Math.hypot((i + 0.5) * TILE - x, (j + 0.5) * TILE - z);
      if (d > 118 || Math.abs((i + 0.5) * TILE) > this.world.hx + 32 || Math.abs((j + 0.5) * TILE) > this.world.hz + 32) continue;
      if (!this.tiles.has(i + ',' + j) && (!todo || d < todo.d)) todo = { i, j, d };
    }
    if (todo) {
      const tex = new THREE.CanvasTexture(this.ground.texture(todo.i, todo.j, this.tilePx)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      const mesh = new THREE.Mesh(this.tileGeo, this.flat(tex, '#fff', 2));
      mesh.position.set((todo.i + 0.5) * TILE, 0, (todo.j + 0.5) * TILE); mesh.renderOrder = -8; mesh.receiveShadow = true;
      this.group.add(mesh); this.tiles.set(todo.i + ',' + todo.j, { mesh, tex });
    }
    for (const [k, t] of this.tiles) if (Math.hypot(t.mesh.position.x - x, t.mesh.position.z - z) > 175) {
      this.group.remove(t.mesh); t.tex.dispose(); (t.mesh.material as THREE.Material).dispose(); this.tiles.delete(k);
    }
  }
  clearTiles() { for (const t of this.tiles.values()) { this.group.remove(t.mesh); t.tex.dispose(); (t.mesh.material as THREE.Material).dispose(); } this.tiles.clear(); }

  // ---------- дома ----------
  private makeHouses() {
    const chunks = new Map<string, Mesher>();
    this.world.map.buildings.forEach((b, i) => {
      const p = b.p, H = b.l * FLOOR, wall = WALLS[(i * 7) % WALLS.length], roof = ROOFS[(i * 5) % ROOFS.length];
      const key = Math.floor(p[0] / CHUNK) + ',' + Math.floor(p[1] / CHUNK);
      let m = chunks.get(key); if (!m) chunks.set(key, (m = new Mesher()));
      const plain = [0.01, 0.985]; // гладкий кусочек фасада без окон
      const shop = this.world.map.signs.some((s) => s.own && inPoly(s.x, s.z, p));
      for (const r of [p, ...(b.i ?? [])]) for (let k = 0; k < r.length; k += 2) {
        const j = (k + 2) % r.length, dx = r[j] - r[k], dz = r[j + 1] - r[k + 1], L = Math.hypot(dx, dz);
        if (L < 0.05) continue;
        const n = [dz / L, 0, -dx / L], cells = Math.round(L / 3.2), wins = b.l >= 3 && !shop && cells > 0;
        const a = [r[k], 0, r[k + 1]], c = [r[j], 0, r[j + 1]], at = (q: number[], y: number) => [q[0], y, q[2]];
        const u0 = ((i * 3 + k) % 4) / 4, u1 = u0 + cells / 4, v1 = b.l / 4;
        const uv = wins ? [u0, 0, u0, v1, u1, v1, u1, 0] : [...plain, ...plain, ...plain, ...plain];
        m.quad(at(a, 0), at(a, H), at(c, H), at(c, 0), n, uv, shop ? '#e9e4d6' : b.shop ? '#8d9196' : wall);
        if (b.shop && L > 1.5) { // сплошное остекление магазинной пристройки
          const off = (q: number[], t: number, y: number, o: number) => [q[0] + (dx / L) * t + n[0] * o, y, q[2] + (dz / L) * t + n[2] * o], flat4 = [...plain, ...plain, ...plain, ...plain], bays = Math.max(1, Math.round(L / 2.3));
          m.quad(off(a, 0.25, 0.55, 0.04), off(a, 0.25, 2.65, 0.04), off(a, L - 0.25, 2.65, 0.04), off(a, L - 0.25, 0.55, 0.04), n, flat4, '#4b6474');
          for (let q = 0; q <= bays; q++) { const t = 0.25 + ((L - 0.5) * q) / bays; m.quad(off(a, t - 0.06, 0.55, 0.07), off(a, t - 0.06, 2.65, 0.07), off(a, t + 0.06, 2.65, 0.07), off(a, t + 0.06, 0.55, 0.07), n, flat4, '#c9ced2'); }
        }
        m.quad(at(a, H), at(a, H + 0.7), at(c, H + 0.7), at(c, H), n, [...plain, ...plain, ...plain, ...plain], shop ? '#1f7a45' : b.shop ? '#6e7379' : '#d8d3c8');
        if (b.l >= 5) m.quad([a[0] + n[0] * 0.06, 0, a[2] + n[2] * 0.06], [a[0] + n[0] * 0.06, 0.9, a[2] + n[2] * 0.06], [c[0] + n[0] * 0.06, 0.9, c[2] + n[2] * 0.06], [c[0] + n[0] * 0.06, 0, c[2] + n[2] * 0.06], n, [...plain, ...plain, ...plain, ...plain], '#8b8781');
      }
      const V = (r: number[]) => { const o: THREE.Vector2[] = []; for (let k = 0; k < r.length; k += 2) o.push(new THREE.Vector2(r[k], r[k + 1])); return o; };
      const outer = V(p), holes = (b.i ?? []).map(V), all = [...outer, ...holes.flat()];
      for (const f of THREE.ShapeUtils.triangulateShape(outer, holes)) {
        const [q, s, t] = f.map((k) => all[k]);
        const up = (s.x - q.x) * (t.y - q.y) - (s.y - q.y) * (t.x - q.x) < 0 ? [q, s, t] : [q, t, s];
        m.tri(up.map((v) => [v.x, H + 0.05, v.y]), [0, 1, 0], plain, roof);
      }
      if (b.l >= 5) this.huts(m, p, H, plain);
    });
    const mat = new THREE.MeshLambertMaterial({ map: facade(), vertexColors: true });
    for (const m of chunks.values()) {
      const mesh = new THREE.Mesh(m.geometry(), mat); mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh);
    }
  }
  private huts(m: Mesher, p: number[], H: number, uv: number[]) {
    let best = 0, a = 0, cx = 0, cz = 0, rad = 0; const n = p.length / 2;
    for (let k = 0; k < p.length; k += 2) { cx += p[k] / n; cz += p[k + 1] / n; const j = (k + 2) % p.length, L = Math.hypot(p[j] - p[k], p[j + 1] - p[k + 1]); if (L > best) { best = L; a = Math.atan2(p[j + 1] - p[k + 1], p[j] - p[k]); } }
    for (let k = 0; k < p.length; k += 2) rad = Math.max(rad, Math.hypot(p[k] - cx, p[k + 1] - cz));
    const q4 = [...uv, ...uv, ...uv, ...uv];
    for (let s = -rad + 11; s < rad; s += 22) {
      const x = cx + Math.cos(a) * s, z = cz + Math.sin(a) * s, w = 1.8, h = 2.6;
      if (![[2, 2], [-2, 2], [2, -2], [-2, -2]].every(([u, v]) => inPoly(x + u, z + v, p))) continue;
      const c = [[x - w, z - w], [x + w, z - w], [x + w, z + w], [x - w, z + w]], N = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];
      for (let i = 0; i < 4; i++) { const u = c[i], v = c[(i + 1) % 4]; m.quad([u[0], H, u[1]], [u[0], H + h, u[1]], [v[0], H + h, v[1]], [v[0], H, v[1]], N[i], q4, '#d5cfc2'); }
      m.quad([x - w, H + h, z - w], [x - w, H + h, z + w], [x + w, H + h, z + w], [x + w, H + h, z - w], [0, 1, 0], q4, '#9a958c');
    }
  }

  // ---------- вывески и номера ----------
  private makeSigns() {
    const { onHouse, onRoof, stands, titles } = placeSigns(this.world, 1.25, 3);
    const atlas = new Atlas(2048, 2048, 44), m = new Mesher(), W = '#fff';
    /** щит с центром (x, y, z), лицом по (nx, nz) */
    const plate = (x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, text: string, color: string) => {
      const uv = atlas.add(text, color, w / h);
      if (!uv) return;
      const rx = nz, rz = -nx, q = w / 2, d = h / 2; // вправо для того, кто смотрит на щит
      m.quad([x - rx * q, y - d, z - rz * q], [x + rx * q, y - d, z + rz * q], [x + rx * q, y + d, z + rz * q], [x - rx * q, y + d, z - rz * q], [nx, 0, nz],
        [uv[0], uv[1], uv[2], uv[1], uv[2], uv[3], uv[0], uv[3]], W);
    };
    const shops = (s: Sign) => s.brand === 'dodo' ? this.dodo(s) : plate(s.x - s.nx * (s.d / 2 - 0.22), 3.5 + s.row * 2.1, s.z - s.nz * (s.d / 2 - 0.22), s.nx, s.nz, s.w, s.d, s.text, s.color);
    const both = (x: number, y: number, z: number, nx: number, nz: number, w: number, h: number, t: string, c: string) => { plate(x, y, z, nx, nz, w, h, t, c); plate(x - nx * 0.05, y, z - nz * 0.05, -nx, -nz, w, h, t, c); };
    for (const l of onHouse.values()) l.forEach(shops);
    for (const s of stands) both(s.x, 2.6, s.z, 0, 1, s.w, s.d, s.text, s.color);
    const roofs = this.world.map.buildings;
    for (const [k, l] of onRoof) for (const s of l) both(s.x, roofs[k].l * FLOOR + 1.6, s.z, 0, 1, s.w, s.d, s.text, s.color);
    roofs.forEach((b, k) => {
      const p = b.p, H = b.l * FLOOR, es: { L: number; k: number }[] = [];
      for (let i = 0; i < p.length; i += 2) es.push({ k: i, L: Math.hypot(p[(i + 2) % p.length] - p[i], p[(i + 3) % p.length] - p[i + 1]) });
      es.sort((a, c) => c.L - a.L);
      const title = titles.get(k);
      for (const e of es.slice(0, 4)) {
        const j = (e.k + 2) % p.length, ux = (p[j] - p[e.k]) / e.L, uz = (p[j + 1] - p[e.k + 1]) / e.L;
        const on = (t: number, out: number): [number, number] => [p[e.k] + ux * t + uz * out, p[e.k + 1] + uz * t - ux * out];
        if (title && e.L > 24) { const [x, z] = on(e.L / 2, 0.3); both(x, H + 3, z, uz, -ux, title.length * 2.35, 4.4, title, '#1f7a45'); }
        if (b.n && e.L > 7) {
          const main = b.s === 'Хабаровская улица', w = Math.max(2, b.n.length * 0.75 + 0.9);
          for (const t of e.L > 40 ? [w / 2 + 1, e.L - w / 2 - 1] : [w / 2 + 0.6]) { const [x, z] = on(t, 0.14); plate(x, b.shop ? H + 1.4 : Math.min(H - 0.8, 5.9 + (onHouse.has(k) ? 4.2 : 0)), z, uz, -ux, w, 1.4, b.n, main ? '#123a80' : '#5d6675'); }
        }
      }
    });
    // номера подъездов на козырьках
    for (const b of roofs) for (let i = 0; i < (b.e?.length ?? 0); i += 5) {
      const [x, z, nx, nz, no] = b.e!.slice(i, i + 5);
      if (no) plate(x + nx * 1.52, 2.86, z + nz * 1.52, nx, nz, 1.9, 0.42, `Подъезд ${no}`, '#123a80');
    }
    const tex = new THREE.CanvasTexture(atlas.cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const mesh = new THREE.Mesh(m.geometry(), new THREE.MeshLambertMaterial({ map: tex, emissive: '#fff', emissiveMap: tex, emissiveIntensity: 0.25 }));
    mesh.frustumCulled = false; this.group.add(mesh);
  }
  /** «Додо Пицца»: вывеска, витрина и знак-флажок на углу. */
  private dodo(s: Sign) {
    const mat = (cv: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return new THREE.MeshLambertMaterial({ map: t, emissive: '#fff', emissiveMap: t, emissiveIntensity: 0.3 }); };
    const g = new THREE.Group(), out = 0.16 - s.d / 2; // к стене
    g.position.set(s.x + s.nx * out, 0, s.z + s.nz * out); g.rotation.y = Math.atan2(s.nx, s.nz);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(s.w, 4), mat(dodoFront())); front.position.y = 2.55; g.add(front);
    const cv = document.createElement('canvas'); cv.width = cv.height = 256; dodoMark(cv.getContext('2d')!, 0, 0, 256);
    const m = mat(cv); m.transparent = true;
    for (const side of [1, -1]) { const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5), m); flag.position.set(s.w / 2 + 0.1 + side * 0.02, 3.6, 0.9); flag.rotation.y = (side * Math.PI) / 2; g.add(flag); }
    this.group.add(g);
  }
  /** Подъезды: дверь, козырёк на столбиках, ступенька. */
  private makePorches() {
    const geo = merge([box(3, 2.55, 0.12, '#8f8574', 0, 1.27, 0.06), box(1.25, 2.1, 0.12, '#5a3b28', -0.35, 1.2, 0.14), box(0.62, 1.5, 0.1, '#5f7f9e', 0.95, 1.4, 0.13), box(0.08, 0.5, 0.08, '#d7dade', 0.1, 1.15, 0.23),
      box(0.22, 0.32, 0.06, '#c9ced4', -1.2, 1.45, 0.15), box(3.4, 0.16, 1.5, '#b9b2a4', 0, 2.68, 0.75), box(2.6, 0.15, 1.4, '#9b978e', 0, 0.075, 0.8), box(0.1, 2.6, 0.1, '#5d6675', -1.5, 1.3, 1.38), box(0.1, 2.6, 0.1, '#5d6675', 1.5, 1.3, 1.38)]);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), lists = new Map<string, number[][]>();
    for (const b of this.world.map.buildings) for (let i = 0; i < (b.e?.length ?? 0); i += 5) {
      const q = b.e!.slice(i, i + 5), k = Math.floor(q[0] / CHUNK) + ',' + Math.floor(q[1] / CHUNK), l = lists.get(k);
      if (l) l.push(q); else lists.set(k, [q]);
    }
    for (const l of lists.values()) {
      const m = new THREE.InstancedMesh(geo, mat, l.length);
      l.forEach(([x, z, nx, nz], i) => m.setMatrixAt(i, M.compose(P.set(x, 0, z), Q.setFromAxisAngle(UP, Math.atan2(nx, nz)), S.set(1, 1, 1))));
      m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); this.group.add(m);
      const c = m.boundingSphere!.center; this.far.push({ o: m, x: c.x, z: c.z });
    }
  }
  /** Таблички остановок: название и номера автобусов. */
  private makeStops() {
    const stops = this.world.map.stops ?? [];
    for (const p of this.world.props) {
      const s = p.kind === 'stop' && stops.find((q) => q.x === p.x && q.z === p.z);
      if (!s) continue;
      const cv = document.createElement('canvas'), c = cv.getContext('2d')!; cv.width = 512; cv.height = 128;
      c.fillStyle = '#fff'; c.fillRect(0, 0, 512, 128); c.fillStyle = '#1557c0'; c.fillRect(4, 4, 504, 58);
      c.textBaseline = 'middle'; c.textAlign = 'left'; c.fillStyle = '#fff'; c.fillRect(14, 12, 42, 42);
      c.font = `700 36px ${FACE}`; c.fillText(s.t, 68, 34, 430); c.fillStyle = '#1557c0'; c.font = `900 34px ${FACE}`; c.textAlign = 'center'; c.fillText('А', 35, 34);
      c.fillStyle = '#10203f'; c.font = `700 38px ${FACE}`; c.fillText(s.r, 256, 96, 492);
      const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
      const m = new THREE.Mesh(merge2(new THREE.PlaneGeometry(4.4, 1.1).translate(0, 3.2, 0.03), new THREE.PlaneGeometry(4.4, 1.1).rotateY(Math.PI).translate(0, 3.2, -0.03)), new THREE.MeshLambertMaterial({ map: t, emissive: '#fff', emissiveMap: t, emissiveIntensity: 0.25 }));
      m.position.set(p.x, 0, p.z); m.rotation.y = -p.a; this.group.add(m); this.boards.set(p.id, m); this.far.push({ o: m, x: p.x, z: p.z });
    }
  }
  private makeLabels() {
    const made = new Map<string, { mat: THREE.Material; geo: THREE.PlaneGeometry }>();
    for (const l of this.ground.labels) {
      let g = made.get(l.text);
      if (!g) {
        const cv = document.createElement('canvas'), c = cv.getContext('2d')!; c.font = `700 72px ${FACE}`;
        cv.width = Math.ceil(c.measureText(l.text).width) + 20; cv.height = 96;
        c.font = `700 72px ${FACE}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#fffdf4'; c.fillText(l.text, cv.width / 2, 50);
        const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
        g = { mat: new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, opacity: 0.92 }), geo: new THREE.PlaneGeometry((cv.width / 96) * 3.6, 3.6).rotateX(-Math.PI / 2) };
        made.set(l.text, g);
      }
      const m = new THREE.Mesh(g.geo, g.mat); m.position.set(l.x, 0.04, l.z); m.renderOrder = -5; this.group.add(m);
      this.labels.push({ m, a: l.a }); this.far.push({ o: m, x: l.x, z: l.z });
    }
  }

  // ---------- деревья, скамейки, заборы, фонари ----------
  private makeProps() {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    const lists = new Map<string, Prop[]>();
    for (const p of this.world.props) { const k = p.kind + ',' + Math.floor(p.x / CHUNK) + ',' + Math.floor(p.z / CHUNK), l = lists.get(k); if (l) l.push(p); else lists.set(k, [p]); }
    const geo = Object.fromEntries(Object.entries(PROP_GEO).map(([k, f]) => [k, f()])) as Record<PropKind, THREE.BufferGeometry>;
    for (const l of lists.values()) {
      const m = new THREE.InstancedMesh(geo[l[0].kind], mat, l.length);
      l.forEach((p, i) => {
        this.slots[p.id] = { mesh: m, i }; this.pose(p, 0, 0, 1);
        const v = (p.id * 37) % 10;
        m.setColorAt(i, p.kind === 'tree' ? C.setRGB(0.86 + v * 0.03, 0.9 + (v % 4) * 0.05, 0.8 + (v % 3) * 0.1) : p.kind === 'car' ? C.set(carColor(p.id)) : C.set('#fff'));
      });
      m.castShadow = true; m.receiveShadow = l[0].kind !== 'tree'; m.computeBoundingSphere(); this.group.add(m);
      const c = m.boundingSphere!.center; this.far.push({ o: m, x: c.x, z: c.z });
    }
  }
  /** fall 0…1 — насколько предмет упал в сторону a; thin — приплюснуть, чтобы не закрывал танк. */
  private pose(p: Prop, a: number, fall: number, thin: number) {
    const s = this.slots[p.id], flat = p.kind === 'car' || p.kind === 'stop';
    Q.setFromAxisAngle(UP, -p.a);
    if (flat) { // машину и павильон танк сплющивает
      const h = p.kind === 'car' ? 1 - fall * 0.62 : 1 - fall * 0.9, board = this.boards.get(p.id);
      if (board) { board.scale.y = h; board.position.y = 0; }
      s.mesh.setMatrixAt(s.i, M.compose(P.set(p.x, 0, p.z), Q, S.set(1 + fall * 0.06, h * thin, 1 + fall * 0.12))); s.mesh.instanceMatrix.needsUpdate = true;
      return;
    }
    if (fall) { AX.set(Math.sin(a), 0, -Math.cos(a)); Q.premultiply(Q2.setFromAxisAngle(AX, -fall * Math.PI * (p.kind === 'tree' ? 0.46 : 0.49))); }
    const k = p.kind === 'tree' ? p.size : 1, low = p.kind === 'tree' || !fall ? 1 : 0.8;
    s.mesh.setMatrixAt(s.i, M.compose(P.set(p.x, fall && p.kind !== 'tree' ? 0.1 : 0, p.z), Q, S.set(k * low, k * thin, k * low)));
    s.mesh.instanceMatrix.needsUpdate = true;
  }
  drop(p: Prop, a: number) { this.thin.delete(p.id); this.falling.set(p.id, { p, a, t: 0 }); }
  reset() { this.falling.clear(); this.thin.clear(); for (const p of this.world.props) { if (p.alive) this.pose(p, 0, 0, 1); else this.pose(p, 1, 1, 0.01); } }

  update(dt: number, tx: number, tz: number, cx: number, cz: number, yaw: number, reach: number) {
    this.stream(tx, tz);
    for (const f of this.far) f.o.visible = (f.x - tx) ** 2 + (f.z - tz) ** 2 < (reach + 70) ** 2;
    for (const l of this.labels) l.m.rotation.y = -(Math.cos(wrap(l.a - Math.PI / 2 - yaw)) < 0 ? l.a + Math.PI : l.a) ;
    for (const [id, f] of this.falling) { f.t = Math.min(1, f.t + dt * (f.p.kind === 'tree' ? 1.7 : 4)); this.pose(f.p, f.a, f.t * f.t, 1); if (f.t >= 1) this.falling.delete(id); }
    // деревья между камерой и танком и прямо перед ним пригибаются
    const L = Math.hypot(tx - cx, tz - cz) || 1, dx = (tx - cx) / L, dz = (tz - cz) / L, hide = new Set<number>();
    this.world.propsNear((tx + cx) / 2 + dx * 5, (tz + cz) / 2 + dz * 5, L / 2 + 9, (p) => {
      if (p.kind !== 'tree') return;
      const t = (p.x - cx) * dx + (p.z - cz) * dz;
      if (t > -3 && t < L + 11 && Math.abs((p.z - cz) * dx - (p.x - cx) * dz) < 3.2) { hide.add(p.id); if (!this.thin.has(p.id)) this.thin.set(p.id, 1); }
    });
    for (const [id, v] of this.thin) {
      const p = this.world.props[id], n = v + ((hide.has(id) ? 0.12 : 1) - v) * Math.min(1, dt * 9);
      if (!p.alive) { this.thin.delete(id); continue; }
      if (!hide.has(id) && n > 0.98) { this.pose(p, 0, 0, 1); this.thin.delete(id); } else { this.pose(p, 0, 0, n); this.thin.set(id, n); }
    }
  }
}
