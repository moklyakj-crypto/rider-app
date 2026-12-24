import { FLOOR, Ground, polyPath } from './ground';
import { screen } from './screen';
import { placeSigns, type Sign } from './signs';
import { dodoTitle } from './dodo';
import { type Bus, BUS } from './sim/bus';
import { type Bit, carColor, type Fx, SKIN } from './fx';
import { type TankKind, TANKS } from './sim/tanks';
import { type Bonus, type Game, KINDS, type Robot } from './sim/game';
import { type Flat, inPoly, TAU } from './sim/geom';
import type { Building, World } from './sim/world';

const EYE = 210; // высота «камеры»: чем выше дом, тем сильнее крыша расходится от центра
const WALLS = ['#e3dccd', '#cfd8dc', '#ead6b8', '#d3dcc8', '#e0c6b4', '#c3ced9'];
const ROOFS = ['#8b8f98', '#969188', '#8a9296', '#9a928c'];
/** корпус, светлые и тёмные детали */
const PAINT: Record<TankKind, [string, string, string]> = { t34: ['#5c6f3a', '#6d8246', '#47562d'], t55: ['#5f7340', '#74894f', '#46562f'], t90: ['#59683f', '#6b7a4d', '#3f4a30'] };
const lift = (h: number) => EYE / (EYE - h);
const mixHex = (hex: string, k: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${[n >> 16, (n >> 8) & 255, n & 255].map((v) => Math.round(Math.min(255, v * k))).join(',')})`;
};

interface House { b: Building; path: Path2D; cx: number; cz: number; rad: number; h: number; walls: string[]; roof: string; huts: [number, number][]; big: boolean; nums: [number, number][]; signs: Sign[]; roofSigns: Sign[]; title?: string }

export class View {
  private ctx: CanvasRenderingContext2D;
  private ground: Ground;
  private houses: House[];
  private trees: HTMLCanvasElement[] = [];
  private treeShadow!: HTMLCanvasElement;
  private W = 0; private H = 0; private dpr = 1; private zoom = 10;
  private cam = { x: 0, z: 0 };
  private tracks: { x: number; z: number; a: number }[] = [];
  private t = 0;
  private stands: Sign[] = [];
  private signZoom = 0;
  /** 0 — всё, 1 — без окон на стенах, 2 — ещё и меньше точек на экране */
  quality = 0;
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  readonly overview: HTMLCanvasElement;
  readonly overviewK = 0.75;

  constructor(readonly canvas: HTMLCanvasElement, private world: World) {
    this.ctx = canvas.getContext('2d', { alpha: false })!;
    this.ground = new Ground(world);
    this.overview = this.ground.overview(this.overviewK);
    this.houses = world.map.buildings.map((b, i) => this.house(b, i));
    this.resize();
  }

  /** Вывески раскладываются заново при смене размера экрана: на телефоне буквы крупнее. */
  private layoutSigns() {
    const { stands, onHouse, onRoof, titles } = placeSigns(this.world, Math.max(1.55, 11.5 / this.zoom));
    this.stands = stands;
    this.houses.forEach((h, i) => { h.signs = onHouse.get(i) ?? []; h.roofSigns = onRoof.get(i) ?? []; h.title = titles.get(i); h.nums = h.nums.filter(([x, z], k) => !k || !h.roofSigns.some((r) => Math.abs(r.x - x) < r.w / 2 + 6 && Math.abs(r.z - z) < 5)); });
  }

  private house(b: Building, i: number): House {
    const p = b.p, path = polyPath(p);
    for (const h of b.i ?? []) polyPath(h, path);
    let cx = 0, cz = 0;
    for (let k = 0; k < p.length; k += 2) { cx += p[k]; cz += p[k + 1]; }
    cx /= p.length / 2; cz /= p.length / 2;
    let rad = 0, best = 0, ea = 0;
    const base = WALLS[(i * 7) % WALLS.length], walls: string[] = [];
    for (let k = 0; k < p.length; k += 2) {
      rad = Math.max(rad, Math.hypot(p[k] - cx, p[k + 1] - cz));
      const n = (k + 2) % p.length, dx = p[n] - p[k], dz = p[n + 1] - p[k + 1], L = Math.hypot(dx, dz) || 1;
      if (L > best) { best = L; ea = Math.atan2(dz, dx); }
      walls.push(mixHex(base, 0.8 + 0.18 * ((dz / L) * -0.7 + (-dx / L) * -0.7)));
    }
    const h = b.l * FLOOR, huts: [number, number][] = [];
    if (b.l >= 5) for (let s = -rad; s < rad; s += 22) {
      const x = cx + Math.cos(ea) * (s + 11), z = cz + Math.sin(ea) * (s + 11);
      if ([[2, 2], [-2, 2], [2, -2], [-2, -2]].every(([u, v]) => inPoly(x + u, z + v, p))) huts.push([x, z]);
    }
    // место для номера: центр, а у домов буквой «Г» — рядом с самой длинной стеной
    let nx = cx, nz = cz;
    if (!inPoly(cx, cz, p)) for (let k = 0; k < p.length; k += 2) {
      const n = (k + 2) % p.length, dx = p[n] - p[k], dz = p[n + 1] - p[k + 1];
      if (Math.hypot(dx, dz) === best) { nx = (p[k] + p[n]) / 2 - (dz / best) * 6; nz = (p[k + 1] + p[n + 1]) / 2 + (dx / best) * 6; }
    }
    // на длинных домах номер повторяется, чтобы его было видно с любого конца
    const nums: [number, number][] = [[nx, nz]];
    for (let s = 34; s < rad; s += 34) for (const q of [s, -s]) {
      const x = nx + Math.cos(ea) * q, z = nz + Math.sin(ea) * q;
      if ([[4, 2], [-4, 2], [4, -2], [-4, -2]].every(([u, v]) => inPoly(x + u, z + v, p))) nums.push([x, z]);
    }
    const free = huts.filter(([x, z]) => nums.every(([a, c]) => Math.hypot(x - a, z - c) > 7));
    return { b, path, cx, cz, rad, h, walls, roof: ROOFS[(i * 5) % ROOFS.length], huts: free, big: b.l >= 3, nums, signs: [], roofSigns: [] };
  }

  resize() {
    this.W = screen.W; this.H = screen.H;
    this.dpr = Math.min(devicePixelRatio || 1, this.quality > 1 ? 1.25 : 2);
    this.canvas.width = Math.round(this.W * this.dpr); this.canvas.height = Math.round(this.H * this.dpr);
    const min = Math.min(this.W, this.H), max = Math.max(this.W, this.H);
    this.zoom = Math.max(min / 70, max / 135);
    this.ground.setScale(Math.min(16, this.zoom * this.dpr));
    this.sprites();
    if (this.signZoom !== this.zoom) { this.signZoom = this.zoom; this.layoutSigns(); }
  }

  private sprites() {
    const S = this.zoom * this.dpr, size = Math.ceil(8 * S);
    const make = (fn: (c: CanvasRenderingContext2D) => void) => {
      const cv = document.createElement('canvas'); cv.width = cv.height = size;
      const c = cv.getContext('2d')!; c.setTransform(S, 0, 0, S, size / 2, size / 2); fn(c); return cv;
    };
    const blob = (c: CanvasRenderingContext2D, r: number, n: number, seed: number) => {
      c.beginPath();
      for (let i = 0; i < n; i++) { const a = (i / n) * TAU + seed, k = r * (0.84 + 0.16 * Math.sin(i * 2.7 + seed * 5)); c.lineTo(Math.cos(a) * k, Math.sin(a) * k); }
      c.closePath(); c.fill();
    };
    const sets = [['#4f7a3a', '#68964a', '#86b35c'], ['#5b8340', '#779f4f', '#98bd66'], ['#47724a', '#5d8c5a', '#7bab70'], ['#6b8a3a', '#8aa848', '#abc562']];
    this.trees = sets.map((cs, i) => make((c) => {
      c.fillStyle = cs[0]; blob(c, 3, 11, i);
      c.fillStyle = cs[1]; c.translate(-0.35, -0.3); blob(c, 2.2, 9, i + 1);
      c.fillStyle = cs[2]; c.translate(-0.4, -0.35); blob(c, 1.15, 7, i + 2);
    }));
    this.treeShadow = make((c) => { c.fillStyle = 'rgba(28,34,54,.26)'; blob(c, 2.9, 11, 0.5); });
  }

  reset(g: Game) { this.cam.x = g.tank.x; this.cam.z = g.tank.z; this.tracks = []; }

  /** Угол от танка на точку экрана. */
  aimAt(g: Game, sx: number, sy: number): number {
    return Math.atan2(this.cam.z + (sy - this.H / 2) / this.zoom - g.tank.z, this.cam.x + (sx - this.W / 2) / this.zoom - g.tank.x);
  }

  render(g: Game, fx: Fx, dt: number, lead: { x: number; y: number } | null) {
    this.t += dt;
    const { ctx, world } = this, T = g.tank, k = 1 - Math.exp(-dt * 5);
    // камера чуть смотрит туда, куда целится игрок
    const lx = lead ? (lead.x - this.W / 2) / this.zoom * 0.22 : Math.cos(T.turret) * 6, lz = lead ? (lead.y - this.H / 2) / this.zoom * 0.22 : Math.sin(T.turret) * 6;
    this.cam.x += (T.x + lx - this.cam.x) * k; this.cam.z += (T.z + lz - this.cam.z) * k;
    const hw = this.W / 2 / this.zoom, hh = this.H / 2 / this.zoom;
    this.cam.x = Math.max(-world.hx + hw, Math.min(world.hx - hw, this.cam.x));
    this.cam.z = Math.max(-world.hz + hh, Math.min(world.hz - hh, this.cam.z));
    if (hw > world.hx) this.cam.x = 0;
    if (hh > world.hz) this.cam.z = 0;
    const sh = this.calm ? 0 : fx.shake * fx.shake * 1.6;
    const cx = this.cam.x + Math.sin(this.t * 71) * sh, cz = this.cam.z + Math.cos(this.t * 83) * sh;
    const S = this.zoom * this.dpr, ox = this.canvas.width / 2, oy = this.canvas.height / 2;
    const x0 = cx - hw, x1 = cx + hw, z0 = cz - hh, z1 = cz + hh;
    /** контекст в метрах на высоте h */
    const at = (h: number) => { const s = S * lift(h); ctx.setTransform(s, 0, 0, s, ox - cx * s, oy - cz * s); };
    const vis = (x: number, z: number, m = 4) => x > x0 - m && x < x1 + m && z > z0 - m && z < z1 + m;

    at(0);
    ctx.fillStyle = '#6d7560'; ctx.fillRect(x0, z0, x1 - x0, z1 - z0);
    this.ground.draw(ctx, Math.max(x0, -world.hx), Math.max(z0, -world.hz), Math.min(x1, world.hx - 0.01), Math.min(z1, world.hz - 0.01));

    // следы гусениц и воронки
    const last = this.tracks[this.tracks.length - 1];
    if (!last || (last.x - T.x) ** 2 + (last.z - T.z) ** 2 > 0.8) { this.tracks.push({ x: T.x, z: T.z, a: T.a }); if (this.tracks.length > 170) this.tracks.shift(); }
    ctx.fillStyle = 'rgba(40,38,34,.20)';
    for (const p of this.tracks) if (vis(p.x, p.z)) {
      const c = Math.cos(p.a), s = Math.sin(p.a);
      for (const side of [1.25, -1.25]) {
        const px = p.x - s * side, pz = p.z + c * side;
        ctx.beginPath(); ctx.moveTo(px - c * 0.22 - s * 0.38, pz - s * 0.22 + c * 0.38); ctx.lineTo(px + c * 0.22 - s * 0.38, pz + s * 0.22 + c * 0.38);
        ctx.lineTo(px + c * 0.22 + s * 0.38, pz + s * 0.22 - c * 0.38); ctx.lineTo(px - c * 0.22 + s * 0.38, pz - s * 0.22 - c * 0.38); ctx.fill();
      }
    }
    for (const s of fx.scorch) if (vis(s.x, s.z)) {
      ctx.fillStyle = 'rgba(35,30,28,.28)'; ctx.beginPath(); ctx.arc(s.x, s.z, s.r, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.arc(s.x, s.z, s.r * 0.55, 0, TAU); ctx.fill();
    }

    // низкие предметы и тени деревьев
    const crowns: [number, number, number, number][] = [], lamps: [number, number, number][] = [];
    world.propsIn(x0 - 5, z0 - 5, x1 + 5, z1 + 5, (p) => {
      if (!p.alive) return this.wreck(p.kind, p.x, p.z, p.a, fx.fallen.get(p.id) ?? 0, p.size);
      if (p.kind === 'tree') {
        const d = 8 * p.size;
        ctx.drawImage(this.treeShadow, p.x + 1.9 - d / 2, p.z + 1.4 - d / 2, d, d);
        crowns.push([p.x, p.z, d, p.id % 4]);
        return;
      }
      if (p.kind === 'lamp') { ctx.fillStyle = 'rgba(28,34,54,.3)'; ctx.fillRect(p.x, p.z - 0.1, 2.6, 0.2); lamps.push([p.x, p.z, p.a]); return; }
      const c = Math.cos(p.a), s = Math.sin(p.a);
      ctx.save(); ctx.transform(c, s, -s, c, p.x, p.z);
      if (p.kind === 'car') this.car(p.id);
      else if (p.kind === 'stop') {
        ctx.fillStyle = 'rgba(28,34,54,.28)'; ctx.fillRect(-2, -0.6, 4.7, 2); ctx.fillStyle = '#3a4552'; ctx.fillRect(-2.2, -0.85, 4.4, 1.7);
        ctx.fillStyle = '#1557c0'; ctx.fillRect(-2, -0.65, 1.3, 1.3); ctx.fillStyle = '#fff'; ctx.font = '700 1.1px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('А', -1.35, 0.06);
      } else if (p.kind === 'fence') {
        ctx.fillStyle = 'rgba(28,34,54,.28)'; ctx.fillRect(-1.5, 0.05, 3, 0.55);
        ctx.fillStyle = p.id % 2 ? '#d9b23c' : '#4d8f5b'; ctx.fillRect(-1.5, -0.14, 3, 0.28);
        ctx.fillStyle = '#5a5140'; ctx.fillRect(-1.55, -0.2, 0.22, 0.4);
      } else {
        ctx.fillStyle = 'rgba(28,34,54,.28)'; ctx.fillRect(-0.8, -0.2, 2, 0.95);
        ctx.fillStyle = '#a8703a'; ctx.fillRect(-0.95, -0.4, 1.9, 0.24); ctx.fillRect(-0.95, -0.08, 1.9, 0.24);
        ctx.fillStyle = '#7d4f26'; ctx.fillRect(-0.95, 0.24, 1.9, 0.22);
      }
      ctx.restore();
    });

    for (const b of fx.bits) if (b.h <= 0.05 && vis(b.x, b.z)) this.bit(b, at);
    at(0);
    for (const b of g.bonuses) if (vis(b.x, b.z)) this.bonus(b);
    for (const b of g.buses) if (vis(b.x, b.z, 9)) this.bus(b, at);
    at(0);
    this.finale(g, at);
    for (const r of g.robots) if (vis(r.x, r.z)) { if (r.kind === 'boss') this.moped(r.x, r.z, r.a, true, r.flash > 0.3); else this.robot(r, at); }
    at(0);
    this.tank(g, at);

    for (const p of g.parcels) {
      at(2 + Math.sin(p.t * Math.PI) * 7);
      ctx.save(); ctx.translate(p.x, p.z); ctx.rotate(p.t * 9 + p.id); ctx.fillStyle = '#f2ede2'; ctx.fillRect(-0.95, -0.95, 1.9, 1.9); ctx.fillStyle = '#e2452f'; ctx.beginPath(); ctx.arc(0, 0, 0.62, 0, TAU); ctx.fill(); ctx.restore();
    }
    at(1.8);
    for (const s of g.shells) {
      const c = Math.cos(s.a), n = Math.sin(s.a);
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255,214,110,.55)'; ctx.lineWidth = 0.42; ctx.beginPath(); ctx.moveTo(s.x - c * 4.5, s.z - n * 4.5); ctx.lineTo(s.x, s.z); ctx.stroke();
      ctx.strokeStyle = '#fffbe6'; ctx.lineWidth = 0.3; ctx.beginPath(); ctx.moveTo(s.x - c * 1.2, s.z - n * 1.2); ctx.lineTo(s.x, s.z); ctx.stroke();
    }
    if (fx.flash) {
      const f = fx.flash;
      ctx.save(); ctx.translate(f.x, f.z); ctx.rotate(f.a); ctx.fillStyle = '#ffd23f';
      ctx.beginPath(); ctx.moveTo(-0.4, 0); for (const [x, y] of [[0.7, -1.2], [1.2, -0.45], [3.6, 0], [1.2, 0.45], [0.7, 1.2]]) ctx.lineTo(x, y); ctx.fill();
      ctx.fillStyle = '#fffbe6'; ctx.beginPath(); ctx.ellipse(0.8, 0, 1.2, 0.45, 0, 0, TAU); ctx.fill(); ctx.restore();
    }
    for (const b of fx.bits) if (b.h > 0.05 && vis(b.x, b.z)) this.bit(b, at);
    at(0.5);
    for (const r of fx.rings) {
      const q = r.t / 0.4;
      ctx.strokeStyle = `rgba(255,246,214,${(1 - q) * 0.8})`; ctx.lineWidth = 0.5 * (1 - q) + 0.05;
      ctx.beginPath(); ctx.arc(r.x, r.z, r.r * (0.3 + 0.7 * q), 0, TAU); ctx.stroke();
    }

    // кроны: над танком и роботами рядом с прицелом полупрозрачные
    at(6);
    for (const [x, z, d, v] of crowns) {
      const near = (x - T.x) ** 2 + (z - T.z) ** 2 < 42 || g.robots.some((r) => Math.abs(r.x - x) < 2.6 && Math.abs(r.z - z) < 2.6);
      ctx.globalAlpha = near ? 0.38 : 0.94;
      ctx.drawImage(this.trees[v], x - d / 2, z - d / 2, d, d);
    }
    ctx.globalAlpha = 1;
    for (const [x, z, a] of lamps) this.lamp(x, z, a, S, ox, oy, cx, cz);

    at(3);
    for (const s of this.stands) if (vis(s.x, s.z, 12)) this.sign(s, [T, ...g.robots]);
    this.drawHouses(cx, cz, x0, z0, x1, z1, S, ox, oy, T.x, T.z, g.robots);

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    this.pops(fx, cx, cz);
    this.pointers(g, cx, cz);
  }

  private wreck(kind: string, x: number, z: number, a: number, fall: number, size: number) {
    const { ctx } = this;
    ctx.save(); ctx.translate(x, z);
    if (kind === 'tree') {
      ctx.rotate(fall);
      ctx.fillStyle = '#6b4a2c'; ctx.fillRect(0, -0.22, 3.6 * size, 0.44);
      ctx.fillStyle = '#5d8442'; ctx.beginPath(); ctx.ellipse(4.6 * size, 0, 2.6 * size, 1.7 * size, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#7ba357'; ctx.beginPath(); ctx.ellipse(4.3 * size, -0.3, 1.6 * size, 0.9 * size, 0, 0, TAU); ctx.fill();
      ctx.fillStyle = '#c9a573'; ctx.beginPath(); ctx.arc(-0.3, 0, 0.3, 0, TAU); ctx.fill();
    } else if (kind === 'lamp') {
      ctx.rotate(fall); ctx.fillStyle = '#6b7280'; ctx.fillRect(0, -0.12, 6, 0.24); ctx.fillStyle = '#c7ccd4'; ctx.fillRect(5.6, -0.3, 0.9, 0.6);
    } else if (kind === 'car' || kind === 'stop') {
      ctx.rotate(a); ctx.fillStyle = '#565b62'; ctx.beginPath(); ctx.moveTo(-2.3, -0.8); ctx.lineTo(0.3, -1.1); ctx.lineTo(2.3, -0.7); ctx.lineTo(2.1, 0.9); ctx.lineTo(-0.4, 0.75); ctx.lineTo(-2.2, 1.1); ctx.fill();
      ctx.fillStyle = '#9fb7c4'; ctx.fillRect(-1, -0.4, 1.3, 0.7);
    } else {
      ctx.rotate(a);
      ctx.fillStyle = kind === 'fence' ? '#a58a36' : '#8a5a2d';
      ctx.fillRect(-1.1, -0.5, 1.3, 0.2); ctx.rotate(0.5); ctx.fillRect(-0.2, 0.2, 1.4, 0.2);
    }
    ctx.restore();
  }

  private car(id: number) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(28,34,54,.3)'; ctx.fillRect(-1.9, -0.6, 4.4, 1.9);
    ctx.fillStyle = carColor(id); ctx.beginPath(); ctx.roundRect(-2.15, -0.89, 4.3, 1.78, 0.4); ctx.fill();
    ctx.fillStyle = '#2a3744'; ctx.beginPath(); ctx.roundRect(-1.55, -0.76, 2.75, 1.52, 0.3); ctx.fill();
    ctx.fillStyle = carColor(id); ctx.fillRect(-1.1, -0.68, 1.6, 1.36);
    ctx.fillStyle = '#fff3c9'; ctx.fillRect(2, -0.75, 0.14, 0.35); ctx.fillRect(2, 0.4, 0.14, 0.35);
  }
  private bus(b: Bus, at: (h: number) => void) {
    const { ctx } = this, c = Math.cos(b.a), s = Math.sin(b.a), h = BUS.half, w = BUS.wide;
    ctx.save(); ctx.transform(c, s, -s, c, b.x + 1, b.z + 0.8); ctx.fillStyle = 'rgba(28,34,54,.32)'; ctx.fillRect(-h, -w, h * 2, w * 2); ctx.restore();
    ctx.save(); ctx.transform(c, s, -s, c, b.x, b.z); ctx.fillStyle = '#0f4ea8'; ctx.fillRect(-h, -w, h * 2, w * 2); ctx.restore();
    at(3); ctx.save(); ctx.transform(c, s, -s, c, b.x, b.z);
    ctx.fillStyle = '#1668d8'; ctx.beginPath(); ctx.roundRect(-h, -w, h * 2, w * 2, 0.4); ctx.fill();
    ctx.fillStyle = '#e9eef4'; ctx.fillRect(-4.9, -0.95, 4.4, 1.9); ctx.fillStyle = '#1a2530'; ctx.fillRect(h - 0.5, -1.05, 0.35, 2.1);
    if (c < 0) ctx.rotate(Math.PI);
    ctx.fillStyle = '#fff'; ctx.font = '700 1.7px "Arial Narrow", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(b.route, c < 0 ? -2.2 : 2.2, 0.1);
    ctx.restore();
  }

  private lamp(x: number, z: number, a: number, S: number, ox: number, oy: number, cx: number, cz: number) {
    const { ctx } = this, s = S * lift(8);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const bx = ox + (x - cx) * S, by = oy + (z - cz) * S;
    const tx = ox + (x + Math.cos(a) * 1.6 - cx) * s, ty = oy + (z + Math.sin(a) * 1.6 - cz) * s;
    ctx.strokeStyle = '#5b616c'; ctx.lineWidth = S * 0.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ox + (x - cx) * s, oy + (z - cz) * s); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.fillStyle = '#fff2c2'; ctx.beginPath(); ctx.arc(tx, ty, S * 0.36, 0, TAU); ctx.fill();
  }

  private drawHouses(cx: number, cz: number, x0: number, z0: number, x1: number, z1: number, S: number, ox: number, oy: number, tx: number, tz: number, robots: Robot[]) {
    const { ctx } = this;
    const movers = [{ x: tx, z: tz }, ...robots];
    const list = this.houses.filter((h) => h.cx + h.rad > x0 - 2 && h.cx - h.rad < x1 + 2 && h.cz + h.rad > z0 - 2 && h.cz - h.rad < z1 + 2);
    list.sort((a, b) => Math.hypot(b.cx - cx, b.cz - cz) - b.rad - (Math.hypot(a.cx - cx, a.cz - cz) - a.rad));
    ctx.lineJoin = 'miter';
    for (const h of list) {
      const p = h.b.p, s1 = S * lift(h.h), n = p.length;
      // крыша не должна прятать танк, стоящий у дальней стены
      const rx = cx + (tx - cx) / lift(h.h), rz = cz + (tz - cz) / lift(h.h);
      ctx.globalAlpha = Math.hypot(tx - h.cx, tz - h.cz) < h.rad + 12 && [[0, 0], [2, 0], [-2, 0], [0, 2], [0, -2]].some(([a, b]) => inPoly(rx + a, rz + b, p)) ? 0.5 : 1;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const wall = (r: Flat, hole: boolean) => {
        for (let i = 0; i < r.length; i += 2) {
          const j = (i + 2) % r.length, ax = r[i] - cx, az = r[i + 1] - cz, bx = r[j] - cx, bz = r[j + 1] - cz;
          if ((ax * (bz - az) - az * (bx - ax)) >= 0) continue; // стена смотрит от центра экрана
          ctx.fillStyle = hole ? h.walls[0] : h.walls[i / 2];
          ctx.beginPath(); ctx.moveTo(ox + ax * S, oy + az * S); ctx.lineTo(ox + bx * S, oy + bz * S);
          ctx.lineTo(ox + bx * s1, oy + bz * s1); ctx.lineTo(ox + ax * s1, oy + az * s1); ctx.fill();
          if (!h.big || this.quality > 0) continue;
          const L = Math.hypot(bx - ax, bz - az), depth = Math.abs(ax * (bz - az) - az * (bx - ax)) / L * (s1 - S) / h.b.l;
          if (depth < 2.2 || L < 4) continue;
          ctx.strokeStyle = 'rgba(52,66,92,.62)'; ctx.lineWidth = depth * 0.5;
          const cells = Math.round(L / 3.2);
          ctx.beginPath();
          for (let f = 0; f < h.b.l; f++) {
            const s = S * lift((f + 0.5) * FLOOR);
            for (let c = 0; c < cells; c++) {
              const u = (c + 0.25) / cells, v = (c + 0.75) / cells;
              ctx.moveTo(ox + (ax + (bx - ax) * u) * s, oy + (az + (bz - az) * u) * s); ctx.lineTo(ox + (ax + (bx - ax) * v) * s, oy + (az + (bz - az) * v) * s);
            }
          }
          ctx.lineCap = 'butt'; ctx.stroke();
        }
      };
      wall(p, false);
      for (const hole of h.b.i ?? []) wall(hole, true);
      if (h.b.e) {
        // козырьки подъездов
        const s = S * lift(2.7), e = h.b.e;
        ctx.setTransform(s, 0, 0, s, ox - cx * s, oy - cz * s); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '700 1.2px Arial, sans-serif';
        for (let i = 0; i < e.length; i += 5) {
          const x = e[i] + e[i + 2] * 0.8, z = e[i + 1] + e[i + 3] * 0.8;
          if (x < x0 - 4 || x > x1 + 4 || z < z0 - 4 || z > z1 + 4) continue;
          ctx.save(); ctx.translate(x, z); ctx.rotate(Math.atan2(e[i + 3], e[i + 2]) - Math.PI / 2); ctx.fillStyle = '#b9b2a4'; ctx.fillRect(-1.7, -0.8, 3.4, 1.6); ctx.restore();
          if (e[i + 4]) { ctx.fillStyle = '#123a80'; ctx.fillText(String(e[i + 4]), x, z + 0.06); }
        }
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      if (h.signs.length) {
        const s = S * lift(3.5);
        ctx.setTransform(s, 0, 0, s, ox - cx * s, oy - cz * s);
        for (const g of h.signs) if (g.x > x0 - 12 && g.x < x1 + 12 && g.z > z0 - 12 && g.z < z1 + 12) this.sign(g, movers);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
      ctx.setTransform(s1, 0, 0, s1, ox - cx * s1, oy - cz * s1);
      ctx.fillStyle = h.roof; ctx.fill(h.path, 'evenodd');
      ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 0.5; ctx.stroke(h.path);
      if (n > 6 && !h.roofSigns.length) for (const [x, z] of h.huts) {
        ctx.fillStyle = 'rgba(28,34,54,.25)'; ctx.fillRect(x - 1, z - 1.2, 4, 3.6);
        ctx.fillStyle = '#b9b7b0'; ctx.fillRect(x - 1.6, z - 1.6, 3.4, 3.2);
      }
      for (const g of h.roofSigns) if (g.x > x0 - 14 && g.x < x1 + 14 && g.z > z0 - 14 && g.z < z1 + 14) this.sign(g, []);
      if (h.title) {
        // название торгового центра крупно на крыше
        const [x, z] = h.nums[0], fs = 6.5, w = h.title.length * fs * 0.56 + 4;
        ctx.font = `800 ${fs}px "Arial Narrow", Arial, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(20,28,50,.3)'; ctx.fillRect(x - w / 2 + 1, z - 4 + 1, w, 8.4);
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(x - w / 2, z - 4.4, w, 8.8, 1.2); ctx.fill();
        ctx.fillStyle = '#1f7a45'; ctx.beginPath(); ctx.roundRect(x - w / 2 + 0.4, z - 4, w - 0.8, 8, 0.9); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.fillText(h.title, x, z + 0.4, w - 2);
      }
      if (h.b.n) {
        // номер дома на крыше; дома по Хабаровской — на синей табличке
        const main = h.b.s === 'Хабаровская улица', w = h.b.n.length * 1.9 + 2.4;
        ctx.font = '700 3.6px "Arial Narrow", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        for (const [x, z] of h.title ? h.nums.slice(1) : h.nums) {
          if (main) {
            ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(x - w / 2 - 0.3, z - 2.7, w + 0.6, 5.4, 1); ctx.fill();
            ctx.fillStyle = '#123a80'; ctx.beginPath(); ctx.roundRect(x - w / 2, z - 2.4, w, 4.8, 0.8); ctx.fill();
          }
          ctx.fillStyle = main ? '#fff' : 'rgba(255,255,255,.8)'; ctx.fillText(h.b.n, x, z + 0.2);
        }
      }
      ctx.globalAlpha = 1;
    }
  }

  /** Вывеска-козырёк вдоль стены. Если под ней кто-то есть, она просвечивает. */
  private sign(g: Sign, movers: { x: number; z: number }[]) {
    const { ctx } = this, c = Math.cos(g.a), s = Math.sin(g.a), w = g.w / 2, d = g.d / 2, base = ctx.globalAlpha;
    if (movers.some((m) => Math.abs((m.x - g.x) * c + (m.z - g.z) * s) < w + 1 && Math.abs((m.z - g.z) * c - (m.x - g.x) * s) < d + 1)) ctx.globalAlpha = base * 0.5;
    ctx.save(); ctx.transform(c, s, -s, c, g.x, g.z);
    if (g.brand === 'dodo') { ctx.translate(-w, -d); dodoTitle(ctx, g.w, g.d); ctx.restore(); ctx.globalAlpha = base; return; }
    ctx.fillStyle = '#fff'; ctx.fillRect(-w, -d, g.w, g.d);
    ctx.fillStyle = g.color; ctx.fillRect(-w + 0.16, -d + 0.16, g.w - 0.32, g.d - 0.32);
    ctx.font = g.font; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fff'; ctx.fillText(g.text, 0, 0.08, g.w - 0.7);
    ctx.restore(); ctx.globalAlpha = base;
  }

  /** Метки, коробки и убегающий курьер финального боя. */
  private finale(g: Game, at: (h: number) => void) {
    const { ctx } = this, boss = g.boss;
    at(0); ctx.lineWidth = 0.35;
    if (boss) { ctx.strokeStyle = '#ff3b30'; ctx.beginPath(); ctx.arc(boss.x, boss.z, 2.6 + Math.sin(this.t * 6) * 0.2, 0, TAU); ctx.stroke(); }
    ctx.strokeStyle = '#ffb52e'; for (const p of g.parcels) { ctx.beginPath(); ctx.arc(p.tx, p.tz, 3.3 - p.t * 1.6, 0, TAU); ctx.stroke(); }
    if (g.wreck) this.moped(g.wreck.x, g.wreck.z, g.wreck.a + 0.6, false, false);
    if (g.runner) {
      const r = g.runner, s = Math.sin(this.t * 13) * 0.35;
      ctx.save(); ctx.translate(r.x, r.z); ctx.rotate(r.a); ctx.fillStyle = '#2c3a55'; ctx.fillRect(-0.3 + s, -0.45, 0.6, 0.3); ctx.fillRect(-0.3 - s, 0.15, 0.6, 0.3);
      ctx.fillStyle = SKIN.boss.body; ctx.beginPath(); ctx.roundRect(-0.4, -0.75, 0.8, 1.5, 0.3); ctx.fill(); ctx.fillRect(0, -0.95, 0.9, 0.25); ctx.fillRect(0, 0.7, 0.9, 0.25);
      ctx.fillStyle = '#fff'; ctx.fillRect(0.8, 0.6, 0.7, 0.6); ctx.fillStyle = SKIN.boss.lid; ctx.beginPath(); ctx.arc(0, 0, 0.42, 0, TAU); ctx.fill(); ctx.restore();
    }
  }
  /** Электромопед главного доставщика сверху. */
  private moped(x: number, z: number, a: number, rider: boolean, lit: boolean) {
    const { ctx } = this, V = lit ? '#fff' : SKIN.boss.body, A = lit ? '#fff' : SKIN.boss.lid;
    ctx.save(); ctx.translate(x, z); ctx.rotate(a); ctx.scale(1.35, 1.35);
    ctx.fillStyle = 'rgba(28,34,54,.3)'; ctx.fillRect(-1.1, -0.2, 2.6, 0.9);
    ctx.fillStyle = '#22262d'; ctx.fillRect(-1.2, -0.12, 0.8, 0.24); ctx.fillRect(0.5, -0.12, 0.8, 0.24); ctx.fillStyle = V; ctx.fillRect(-0.8, -0.24, 1.6, 0.48);
    ctx.fillStyle = '#22262d'; ctx.fillRect(0.45, -0.6, 0.12, 1.2);
    if (rider) {
      ctx.fillStyle = V; ctx.fillRect(-0.05, -0.55, 0.6, 0.2); ctx.fillRect(-0.05, 0.35, 0.6, 0.2); ctx.beginPath(); ctx.roundRect(-0.45, -0.48, 0.55, 0.96, 0.2); ctx.fill();
      ctx.fillStyle = A; ctx.fillRect(-1.3, -0.5, 0.85, 1); ctx.fillStyle = V; ctx.fillRect(-1.3, -0.1, 0.85, 0.2);
      ctx.fillStyle = A; ctx.beginPath(); ctx.arc(-0.05, 0, 0.32, 0, TAU); ctx.fill(); ctx.fillStyle = '#1b232c'; ctx.fillRect(0.1, -0.2, 0.14, 0.4);
    }
    ctx.restore();
  }

  private robot(r: Robot, at: (h: number) => void) {
    const { ctx } = this, skin = SKIN[r.kind], K = r.kind === 'armor' ? 1.25 : r.kind === 'fast' ? 1 : 1.1;
    const c = Math.cos(r.a) * K, s = Math.sin(r.a) * K;
    const local = () => ctx.transform(c, s, -s, c, r.x, r.z);
    ctx.fillStyle = 'rgba(28,34,54,.3)'; ctx.beginPath(); ctx.ellipse(r.x + 0.5, r.z + 0.4, 1.25 * K, 0.95 * K, r.a, 0, TAU); ctx.fill();
    ctx.save(); local();
    // свет фонариков
    ctx.fillStyle = 'rgba(255,240,170,.20)'; ctx.beginPath(); ctx.moveTo(0.9, -0.4); ctx.lineTo(4.6, -1.7); ctx.lineTo(4.6, 1.7); ctx.lineTo(0.9, 0.4); ctx.fill();
    ctx.fillStyle = '#23262c';
    for (const x of [-0.95, -0.24, 0.47]) { ctx.fillRect(x, -0.88, 0.52, 0.3); ctx.fillRect(x, 0.58, 0.52, 0.3); }
    ctx.restore();
    at(0.9); ctx.save(); local();
    ctx.fillStyle = r.flash > 0.3 ? '#ffffff' : skin.body; ctx.beginPath(); ctx.roundRect(-1, -0.64, 2, 1.28, 0.32); ctx.fill();
    ctx.strokeStyle = 'rgba(30,34,46,.45)'; ctx.lineWidth = 0.08; ctx.stroke();
    ctx.fillStyle = skin.lid; ctx.beginPath(); ctx.roundRect(-0.72, -0.44, 1.12, 0.88, 0.16); ctx.fill();
    if (r.kind === 'armor') {
      ctx.fillStyle = '#c9d1da'; for (const [x, y] of [[-0.85, -0.5], [0.75, -0.5], [-0.85, 0.5], [0.75, 0.5]]) { ctx.beginPath(); ctx.arc(x, y, 0.07, 0, TAU); ctx.fill(); }
      for (let i = 0; i < KINDS.armor.hp; i++) { ctx.fillStyle = i < r.hp ? '#ffd23f' : '#2b313b'; ctx.fillRect(-0.55 + i * 0.29, -0.12, 0.2, 0.24); }
    } else if (r.kind === 'fast') { ctx.fillStyle = '#fff'; ctx.fillRect(-0.6, -0.08, 0.86, 0.16); }
    ctx.fillStyle = '#fff6c9'; ctx.beginPath(); ctx.arc(0.92, -0.38, 0.16, 0, TAU); ctx.arc(0.92, 0.38, 0.16, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e5383b'; ctx.fillRect(-1.05, -0.5, 0.12, 0.24); ctx.fillRect(-1.05, 0.26, 0.12, 0.24);
    ctx.restore();
    // флажок на гибкой антенне
    at(1.6);
    const px = r.x - Math.cos(r.a) * 0.8, pz = r.z - Math.sin(r.a) * 0.8, w = Math.sin(this.t * 9 + r.id) * 0.25, back = r.a + Math.PI + w;
    const fx = px + Math.cos(back) * 0.5, fz = pz + Math.sin(back) * 0.5;
    ctx.strokeStyle = '#30343c'; ctx.lineWidth = 0.09; ctx.beginPath(); ctx.moveTo(px, pz); ctx.lineTo(fx, fz); ctx.stroke();
    ctx.fillStyle = skin.flag; ctx.beginPath(); ctx.moveTo(fx, fz);
    ctx.lineTo(fx + Math.cos(back + 0.45) * 1.05, fz + Math.sin(back + 0.45) * 1.05); ctx.lineTo(fx + Math.cos(back - 0.35) * 0.8, fz + Math.sin(back - 0.35) * 0.8); ctx.fill();
    at(0);
  }

  private tank(g: Game, at: (h: number) => void) {
    const { ctx } = this, t = g.tank, c = Math.cos(t.a), s = Math.sin(t.a), [body, light, dark] = PAINT[g.kind];
    ctx.save(); ctx.transform(c, s, -s, c, t.x + 0.9, t.z + 0.65); ctx.fillStyle = 'rgba(28,34,54,.36)'; ctx.fillRect(-3.1, -1.75, 6.2, 3.5); ctx.restore();
    ctx.save(); ctx.transform(c, s, -s, c, t.x, t.z);
    if (t.boost > 0) { ctx.fillStyle = 'rgba(255,159,28,.8)'; for (const y of [-0.8, 0.8]) { ctx.beginPath(); ctx.moveTo(-3, y - 0.4); ctx.lineTo(-4.4 - Math.sin(this.t * 50) * 0.7, y); ctx.lineTo(-3, y + 0.4); ctx.fill(); } }
    // гусеницы с бегущими траками
    ctx.fillStyle = '#2b2d2a'; ctx.beginPath(); ctx.roundRect(-3.1, -1.75, 6.2, 0.95, 0.3); ctx.roundRect(-3.1, 0.8, 6.2, 0.95, 0.3); ctx.fill();
    ctx.fillStyle = '#4c4f49';
    const roll = ((t.x * c + t.z * s) % 0.7 + 0.7) % 0.7;
    for (let x = -3 + (0.7 - roll); x < 2.9; x += 0.7) { ctx.fillRect(x, -1.7, 0.2, 0.85); ctx.fillRect(x, 0.85, 0.2, 0.85); }
    ctx.restore();
    at(1.2); ctx.save(); ctx.transform(c, s, -s, c, t.x, t.z);
    if (g.kind === 't90') { ctx.fillStyle = dark; ctx.fillRect(-2.9, -1.9, 5.6, 0.5); ctx.fillRect(-2.9, 1.4, 5.6, 0.5); }
    ctx.fillStyle = body; ctx.beginPath(); ctx.moveTo(-2.8, -1.25); ctx.lineTo(2.2, -1.25); ctx.lineTo(2.95, -0.75); ctx.lineTo(2.95, 0.75); ctx.lineTo(2.2, 1.25); ctx.lineTo(-2.8, 1.25); ctx.fill();
    ctx.fillStyle = light; ctx.fillRect(-2.7, -1.15, 4.7, 0.5);
    if (g.kind === 't34') for (const y of [-1.65, 1.2]) { ctx.fillRect(-2.5, y, 1.2, 0.45); ctx.fillRect(-1.1, y, 1.2, 0.45); } // бочки по бортам
    ctx.fillStyle = dark; for (let i = 0; i < 4; i++) ctx.fillRect(-2.55 + i * 0.32, -0.75, 0.16, 1.5);
    ctx.fillStyle = '#fff2b8'; ctx.beginPath(); ctx.arc(2.65, -0.8, 0.17, 0, TAU); ctx.arc(2.65, 0.8, 0.17, 0, TAU); ctx.fill();
    ctx.restore();
    at(2.1); const tc = Math.cos(t.turret), ts = Math.sin(t.turret);
    ctx.save(); ctx.transform(tc, ts, -ts, tc, t.x + 0.45, t.z + 0.4); ctx.fillStyle = 'rgba(20,26,20,.3)'; ctx.beginPath(); ctx.ellipse(-0.1, 0, 1.6, 1.3, 0, 0, TAU); ctx.fill(); ctx.restore();
    ctx.save(); ctx.transform(tc, ts, -ts, tc, t.x, t.z);
    const back = t.recoil * t.recoil * 0.9;
    const tip = { t34: 3.9, t55: 4.4, t90: 4.8 }[g.kind];
    ctx.fillStyle = dark; ctx.fillRect(0.8 - back, -0.2, tip - 0.8, 0.4);
    if (g.kind === 't55') ctx.fillRect(tip - 0.65 - back, -0.3, 0.55, 0.6); else if (g.kind === 't90') ctx.fillRect(2.7 - back, -0.31, 0.8, 0.62);
    ctx.fillStyle = light; ctx.strokeStyle = 'rgba(30,38,20,.5)'; ctx.lineWidth = 0.1; ctx.beginPath();
    if (g.kind === 't55') ctx.ellipse(-0.1, 0, 1.65, 1.4, 0, 0, TAU);
    else for (const [x, y] of g.kind === 't34' ? [[1.4, -0.55], [1.4, 0.55], [0.5, 1.15], [-1.1, 1.1], [-1.7, 0.6], [-1.7, -0.6], [-1.1, -1.1], [0.5, -1.15]] : [[1.7, -0.4], [1.7, 0.4], [0.8, 1.35], [-1, 1.4], [-2.2, 1], [-2.2, -1], [-1, -1.4], [0.8, -1.35]]) ctx.lineTo(x, y);
    ctx.closePath(); ctx.fill(); ctx.stroke();
    if (g.kind === 't90') { ctx.fillStyle = '#9a8d62'; for (const q of [1, -1]) { ctx.save(); ctx.translate(1.05, q * 0.8); ctx.rotate(-q * 0.6); ctx.fillRect(-0.5, -0.24, 1, 0.48); ctx.restore(); } ctx.fillStyle = '#ff3a22'; ctx.fillRect(1.35, -0.62, 0.22, 0.26); ctx.fillRect(1.35, 0.36, 0.22, 0.26); }
    ctx.strokeStyle = 'rgba(30,38,20,.5)'; ctx.fillStyle = body; ctx.beginPath(); ctx.arc(-0.35, -0.5, 0.42, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f4f1e8'; ctx.font = '700 0.85px "Arial Narrow", Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(TANKS[g.kind].number, -0.45, 0.45);
    ctx.restore();
    // кольцо перезарядки
    if (t.reload > 0) {
      ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 0.22;
      ctx.beginPath(); ctx.arc(t.x, t.z, 3.9, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - t.reload / g.reloadTime)); ctx.stroke();
    }
    at(0);
  }

  private bonus(b: Bonus) {
    if (b.left < 4 && Math.sin(this.t * 14) < -0.2) return;
    const { ctx } = this, k = 1 + Math.sin(this.t * 4 + b.id) * 0.07, col = { rapid: '#ff8a1e', boost: '#2f7dd6', time: '#2f9d62' }[b.kind];
    ctx.save(); ctx.translate(b.x, b.z);
    ctx.fillStyle = 'rgba(255,255,255,.28)'; ctx.beginPath(); ctx.arc(0, 0, 2.5 * k, 0, TAU); ctx.fill();
    ctx.scale(k, k);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.roundRect(-1.5, -1.5, 3, 3, 0.7); ctx.fill();
    ctx.fillStyle = col; ctx.beginPath(); ctx.roundRect(-1.27, -1.27, 2.54, 2.54, 0.5); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 0.28;
    if (b.kind === 'time') { ctx.font = '700 1.45px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('+15', 0, 0.08); }
    else if (b.kind === 'boost') for (const x of [-0.7, 0.05]) { ctx.beginPath(); ctx.moveTo(x, -0.75); ctx.lineTo(x + 0.7, 0); ctx.lineTo(x, 0.75); ctx.stroke(); }
    else for (const x of [-0.65, 0, 0.65]) { ctx.beginPath(); ctx.moveTo(x - 0.22, 0.75); ctx.lineTo(x - 0.22, -0.3); ctx.quadraticCurveTo(x, -1.1, x + 0.22, -0.3); ctx.lineTo(x + 0.22, 0.75); ctx.fill(); }
    ctx.restore();
  }

  private bit(b: Bit, at: (h: number) => void) {
    const { ctx } = this, q = b.t / b.max, fade = Math.min(1, (1 - q) * 4);
    at(Math.min(20, b.h)); ctx.fillStyle = b.c;
    if (b.k === 'smoke' || b.k === 'fire') {
      ctx.globalAlpha = b.k === 'smoke' ? 0.75 * (1 - q) : 1;
      ctx.beginPath(); ctx.arc(b.x, b.z, b.s * (b.k === 'smoke' ? 0.6 + q * 1.3 : 1 - q * 0.8), 0, TAU); ctx.fill(); ctx.globalAlpha = 1; return;
    }
    if (b.k === 'spark') { ctx.strokeStyle = b.c; ctx.lineWidth = b.s; ctx.beginPath(); ctx.moveTo(b.x, b.z); ctx.lineTo(b.x - b.vx * 0.05, b.z - b.vz * 0.05); ctx.stroke(); return; }
    ctx.globalAlpha = fade;
    ctx.save(); ctx.translate(b.x, b.z); ctx.rotate(b.r); const s = b.s;
    switch (b.k) {
      case 'wheel': ctx.beginPath(); ctx.arc(0, 0, s, 0, TAU); ctx.fill(); ctx.fillStyle = '#9aa1ab'; ctx.beginPath(); ctx.arc(0, 0, s * 0.45, 0, TAU); ctx.fill(); break;
      case 'plate': ctx.fillRect(-s, -s * 0.6, s * 2, s * 1.2); break;
      case 'plank': ctx.fillRect(-s, -0.12, s * 2, 0.24); break;
      case 'leaf': ctx.beginPath(); ctx.ellipse(0, 0, s, s * 0.6, 0, 0, TAU); ctx.fill(); break;
      case 'box': ctx.fillRect(-s, -s * 0.8, s * 2, s * 1.6); ctx.fillStyle = 'rgba(255,255,255,.55)'; ctx.fillRect(-s * 0.18, -s * 0.8, s * 0.36, s * 1.6); ctx.strokeStyle = 'rgba(70,40,10,.5)'; ctx.lineWidth = 0.07; ctx.strokeRect(-s, -s * 0.8, s * 2, s * 1.6); break;
      case 'pizza':
        ctx.fillRect(-s, -s, s * 2, s * 2); ctx.fillStyle = '#d9822b'; ctx.beginPath(); ctx.arc(0, 0, s * 0.84, 0, TAU); ctx.fill();
        ctx.fillStyle = '#f7c948'; ctx.beginPath(); ctx.arc(0, 0, s * 0.7, 0, TAU); ctx.fill(); ctx.fillStyle = '#c92a2a';
        for (const [x, y] of [[-0.3, -0.2], [0.25, -0.3], [0.1, 0.3], [-0.35, 0.3]]) { ctx.beginPath(); ctx.arc(x * s, y * s, s * 0.14, 0, TAU); ctx.fill(); } break;
      case 'slice': ctx.beginPath(); ctx.moveTo(-s, 0); ctx.lineTo(s, -s * 0.6); ctx.lineTo(s, s * 0.6); ctx.fill(); ctx.fillStyle = '#c92a2a'; ctx.beginPath(); ctx.arc(s * 0.4, 0, s * 0.2, 0, TAU); ctx.fill(); break;
      case 'bag': ctx.beginPath(); ctx.moveTo(-s * 0.7, -s * 0.8); ctx.lineTo(s * 0.7, -s * 0.8); ctx.lineTo(s * 0.9, s * 0.8); ctx.lineTo(-s * 0.9, s * 0.8); ctx.fill(); ctx.strokeStyle = 'rgba(60,45,30,.7)'; ctx.lineWidth = 0.1; ctx.beginPath(); ctx.arc(0, -s * 0.8, s * 0.35, Math.PI, 0); ctx.stroke(); break;
    }
    ctx.restore(); ctx.globalAlpha = 1;
  }

  private pops(fx: Fx, cx: number, cz: number) {
    const { ctx } = this;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (const p of fx.pops) {
      const x = this.W / 2 + (p.x - cx) * this.zoom, y = this.H / 2 + (p.z - cz) * this.zoom - 24 - p.t * 42;
      ctx.globalAlpha = Math.min(1, (1.1 - p.t) * 3);
      ctx.font = `800 ${p.big ? 24 : 19}px "Arial Narrow", Arial, sans-serif`;
      ctx.strokeStyle = 'rgba(16,26,58,.85)'; ctx.lineWidth = 5; ctx.strokeText(p.text, x, y); ctx.fillStyle = p.color; ctx.fillText(p.text, x, y);
    }
    ctx.globalAlpha = 1;
  }

  /** Стрелки на краю экрана: где ближайшие роботы, если рядом никого не видно. */
  private pointers(g: Game, cx: number, cz: number) {
    const { ctx } = this, hw = this.W / 2, hh = this.H / 2;
    const off = g.robots.map((r) => ({ r, x: (r.x - cx) * this.zoom, y: (r.z - cz) * this.zoom, d: Math.hypot(r.x - g.tank.x, r.z - g.tank.z) }));
    if (off.filter((o) => Math.abs(o.x) < hw - 10 && Math.abs(o.y) < hh - 10).length > 2) return;
    for (const o of off.filter((o) => Math.abs(o.x) > hw || Math.abs(o.y) > hh).sort((a, b) => a.d - b.d).slice(0, 3)) {
      const k = Math.min((hw - 26) / Math.abs(o.x || 1), (hh - 26) / Math.abs(o.y || 1));
      ctx.save(); ctx.translate(hw + o.x * k, hh + o.y * k); ctx.rotate(Math.atan2(o.y, o.x));
      ctx.fillStyle = SKIN[o.r.kind].flag; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.5; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(-7, -9); ctx.lineTo(-3, 0); ctx.lineTo(-7, 9); ctx.closePath(); ctx.stroke(); ctx.fill(); ctx.restore();
    }
  }

  minimap(cv: HTMLCanvasElement, g: Game) {
    const c = cv.getContext('2d')!, n = cv.width, span = 270, k = n / span, T = g.tank, o = this.overviewK, W = this.world;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = '#59614f'; c.fillRect(0, 0, n, n);
    c.setTransform(k, 0, 0, k, n / 2 - T.x * k, n / 2 - T.z * k);
    c.drawImage(this.overview, -W.hx, -W.hz, this.overview.width / o, this.overview.height / o);
    const lim = span / 2 - 5;
    for (const b of g.bonuses) { c.fillStyle = '#9ff0c0'; c.strokeStyle = '#0f2a5c'; c.lineWidth = 1.5; c.beginPath(); c.rect(b.x - 4.5, b.z - 4.5, 9, 9); c.fill(); c.stroke(); }
    for (const b of g.buses) if (Math.abs(b.x - T.x) < lim && Math.abs(b.z - T.z) < lim) { c.save(); c.translate(b.x, b.z); c.rotate(b.a); c.fillStyle = '#3d8bff'; c.strokeStyle = '#fff'; c.lineWidth = 1; c.fillRect(-7, -2.6, 14, 5.2); c.strokeRect(-7, -2.6, 14, 5.2); c.restore(); }
    for (const r of g.robots) {
      const x = T.x + Math.max(-lim, Math.min(lim, r.x - T.x)), z = T.z + Math.max(-lim, Math.min(lim, r.z - T.z));
      c.fillStyle = { normal: '#ffffff', fast: '#ffc42e', armor: '#ff4d4d', boss: '#c23bff' }[r.kind]; c.strokeStyle = '#1a2036'; c.lineWidth = 1.6;
      c.beginPath(); c.arc(x, z, r.kind === 'boss' ? 8 : 4.2, 0, TAU); c.fill(); c.stroke();
    }
    c.translate(T.x, T.z); c.rotate(T.turret); c.fillStyle = 'rgba(255,255,255,.28)'; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, 46, -0.3, 0.3); c.fill();
    c.rotate(T.a - T.turret); c.fillStyle = '#3dd16f'; c.strokeStyle = '#0d2b16'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(11, 0); c.lineTo(-8, -7.5); c.lineTo(-4, 0); c.lineTo(-8, 7.5); c.closePath(); c.fill(); c.stroke();
  }
}
