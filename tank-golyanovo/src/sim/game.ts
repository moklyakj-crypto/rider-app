import { clamp, nearSeg, rng, TAU, turnTo, wrap } from './geom';
import { C, type Prop, World } from './world';
import { type Bus, BUS, BusLine, inBus, pushOut, rayBus } from './bus';
import { type TankKind, TANKS } from './tanks';
import { findPath, sightClear } from './nav';

export type RobotKind = 'normal' | 'fast' | 'armor' | 'boss';
export type BonusKind = 'rapid' | 'boost' | 'time';

export const ROUND = 180;
/** финальный бой: сколько на него даётся, секунд, и сколько стоит каждая сэкономленная */
export const BOSS_TIME = 75;
const BOSS_SECOND = 5, THROW_TIME = 1.3, STICKY = 2.2, FINE = 20;
const SHELL_SPEED = 85, SHELL_RANGE = 80, BONUS_TIME = 10;
/** сколько роботов держим на карте в каждую из шести 30-секундных волн */
const WAVES = [12, 17, 22, 28, 34, 40];

export const KINDS: Record<RobotKind, { points: number; hp: number; walk: number; run: number; scare: number }> = {
  normal: { points: 10, hp: 1, walk: 2.6, run: 5, scare: 21 },
  fast: { points: 25, hp: 1, walk: 4.6, run: 8.6, scare: 27 },
  armor: { points: 50, hp: 3, walk: 2, run: 3.6, scare: 17 },
  boss: { points: 500, hp: 16, walk: 7.5, run: 10, scare: 13 },
};

export interface Robot {
  id: number; kind: RobotKind; x: number; z: number; a: number; v: number; hp: number;
  path: number[]; wp: number; think: number; flee: number; fleeA: number;
  stuck: number; px: number; pz: number; flash: number; wait: number;
}
export interface Shell { x: number; z: number; a: number; left: number }
export interface Bonus { id: number; kind: BonusKind; x: number; z: number; left: number }
/** Коробка, которую бросил главный доставщик: летит дугой в точку (tx, tz). */
export interface Parcel { id: number; x: number; z: number; x0: number; z0: number; tx: number; tz: number; t: number }
export type GameEvent =
  | { t: 'boss' }
  | { t: 'throw'; x: number; z: number }
  | { t: 'splat'; x: number; z: number; hit: boolean }
  | { t: 'shoot'; x: number; z: number; a: number }
  | { t: 'explode'; x: number; z: number; big: boolean }
  | { t: 'kill'; x: number; z: number; a: number; kind: RobotKind; points: number; mult: number; crush: boolean }
  | { t: 'dent'; x: number; z: number; a: number; kind: RobotKind }
  | { t: 'break'; p: Prop; a: number }
  | { t: 'bonus'; kind: BonusKind; x: number; z: number }
  | { t: 'wave'; n: number }
  | { t: 'streak'; mult: number }
  | { t: 'lost' }
  | { t: 'horn'; x: number; z: number }
  | { t: 'bump'; v: number }
  | { t: 'end' };

export interface Input {
  /** −1…1: танковое управление с клавиатуры */
  throttle: number; steer: number;
  /** джойстик: ехать в эту сторону экрана */
  driveA: number; driveM: number;
  /** куда смотрит башня; null — оставить как есть */
  aim: number | null;
  /** помощь прицела для пальцев */
  assist: boolean;
  fire: boolean;
}

export class Game {
  time = ROUND; clock = 0; score = 0; streak = 0; bestMult = 1; kills = 0; shots = 0; wave = 0; over = false;
  /** обход дворов → бой с главным доставщиком → несколько секунд после победы */
  phase: 'patrol' | 'boss' | 'won' = 'patrol';
  /** курьер, который бросил разбитый мопед и убегает с поднятыми руками */
  runner: Robot | null = null;
  wreck: { x: number; z: number; a: number } | null = null;
  parcels: Parcel[] = [];
  tank = { x: 0, z: 0, a: 0, turret: 0, v: 0, reload: 0, rapid: 0, boost: 0, recoil: 0, sticky: 0 };
  robots: Robot[] = []; shells: Shell[] = []; bonuses: Bonus[] = []; buses: Bus[] = [];
  events: GameEvent[] = [];
  private rnd: () => number;
  private ids = 1; private spawnT = 0; private bonusT = 18;
  private trigger = 0; private throwT = 2; private ramT = 0; private wonT = 0;
  private out = [0, 0];
  private line: BusLine;

  constructor(readonly world: World, seed = Date.now(), start?: { x: number; z: number; a: number }, readonly kind: TankKind = 't55') {
    this.rnd = rng(seed);
    world.restoreProps();
    const s = start ?? { x: 0, z: 0, a: 0 };
    Object.assign(this.tank, s, { turret: s.a });
    // расчистить место старта
    world.propsNear(s.x, s.z, 7, (p) => world.breakProp(p));
    this.line = new BusLine(world);
    this.placeBuses();
    for (let i = 0; i < WAVES[0]; i++) this.spawn(i < 5 ? 24 : 40, i < 5 ? 55 : 130);
  }

  get mult() { return Math.min(5, 1 + Math.floor(this.streak / 3)); }
  get spec() { return TANKS[this.kind]; }
  get reloadTime() { return this.spec.reload * (this.tank.rapid > 0 ? 0.35 : 1); }
  get boss() { return this.robots.find((r) => r.kind === 'boss') ?? null; }

  private pickKind(): RobotKind {
    const r = this.rnd(), w = this.wave;
    return r < 0.12 + w * 0.02 ? 'armor' : r < 0.34 + w * 0.05 ? 'fast' : 'normal';
  }
  private spawn(rMin: number, rMax: number) {
    const s = this.world.randomSpot(this.rnd, this.tank.x, this.tank.z, rMin, rMax);
    if (!s) return;
    this.robots.push(this.make(this.pickKind(), s[0], s[1]));
  }
  private make(kind: RobotKind, x: number, z: number): Robot {
    return { id: this.ids++, kind, x, z, a: this.rnd() * TAU, v: 0, hp: KINDS[kind].hp,
      path: [], wp: 0, think: this.rnd() * 0.6, flee: 0, fleeA: 0, stuck: 0, px: x, pz: z, flash: 0, wait: this.rnd() };
  }

  step(dt: number, input: Input) {
    if (this.over) return;
    this.clock += dt;
    if (this.phase === 'won') { if ((this.wonT -= dt) <= 0) this.finish(); } else this.time -= dt;
    const w = Math.min(WAVES.length - 1, Math.floor(this.clock / 30));
    if (w > this.wave) { this.wave = w; this.events.push({ t: 'wave', n: w + 1 }); }

    this.moveBuses(dt);
    this.moveTank(dt, input);
    this.crush();
    this.moveShells(dt);
    for (const r of this.robots) this.moveRobot(r, dt);
    if (this.runner) this.moveRobot(this.runner, dt);
    this.moveBoss(dt);
    this.updateBonuses(dt);

    this.spawnT -= dt;
    if (this.phase === 'patrol' && this.spawnT <= 0) {
      this.spawnT = 0.35;
      const t = this.tank;
      // отставшие далеко роботы переезжают ближе к танку
      this.robots = this.robots.filter((r) => (r.x - t.x) ** 2 + (r.z - t.z) ** 2 < 210 ** 2);
      if (this.robots.length < WAVES[this.wave]) this.spawn(50, 135);
    }
    if (this.time <= 0 && this.phase !== 'won') { if (this.phase === 'patrol') this.startBoss(); else { this.time = 0; this.finish(); } }
  }
  private finish() { this.over = true; this.events.push({ t: 'end' }); }

  // ---------- главный доставщик ----------
  private bossSpot() {
    const { x, z } = this.tank, W = this.world;
    return W.randomSpot(this.rnd, x, z, 26, 45) ?? W.randomSpot(this.rnd, x, z, 20, 90) ?? W.randomSpot(this.rnd, x, z, 0, 2000) ?? [x + 20, z];
  }
  private startBoss() {
    const t = this.tank;
    this.phase = 'boss'; this.time = BOSS_TIME; this.throwT = 2.5;
    // новых роботов больше нет, рядом остаются только те, кто уже был поблизости
    this.robots = this.robots.filter((r) => Math.hypot(r.x - t.x, r.z - t.z) < 45);
    const s = this.bossSpot(), b = this.make('boss', s[0], s[1]);
    b.wait = 0; this.robots.push(b);
    this.events.push({ t: 'boss' });
  }
  private moveBoss(dt: number) {
    const t = this.tank, b = this.boss;
    this.ramT = Math.max(0, this.ramT - dt);
    if (b) {
      const d = Math.hypot(b.x - t.x, b.z - t.z);
      if (d > 85) { const s = this.bossSpot(); Object.assign(b, { x: s[0], z: s[1], path: [], wp: 0, think: 0 }); }
      this.throwT -= dt;
      if (this.throwT <= 0) {
        const clear = d < 48 && this.world.raycast(b.x, b.z, Math.atan2(t.z - b.z, t.x - b.x), d) >= d;
        this.throwT = clear ? 1.9 + this.rnd() * 0.9 : 0.3;
        if (clear) { // бросает с упреждением, но не идеально: от коробки можно уехать
          const lead = THROW_TIME * this.rnd() * 1.1, miss = () => (this.rnd() - 0.5) * 3;
          this.parcels.push({ id: this.ids++, x: b.x, z: b.z, x0: b.x, z0: b.z, tx: t.x + Math.cos(t.a) * t.v * lead + miss(), tz: t.z + Math.sin(t.a) * t.v * lead + miss(), t: 0 });
          this.events.push({ t: 'throw', x: b.x, z: b.z });
        }
      }
    }
    this.parcels = this.parcels.filter((p) => {
      p.t = Math.min(1, p.t + dt / THROW_TIME);
      p.x = p.x0 + (p.tx - p.x0) * p.t; p.z = p.z0 + (p.tz - p.z0) * p.t;
      if (p.t < 1) return true;
      const hit = this.phase === 'boss' && Math.hypot(p.x - t.x, p.z - t.z) < 3.3;
      if (hit) { t.sticky = STICKY; this.score = Math.max(0, this.score - FINE); this.streak = 0; }
      this.events.push({ t: 'splat', x: p.x, z: p.z, hit });
      return false;
    });
  }
  /** Мопед разбит, курьер цел: он соскакивает и убегает. */
  private winBoss(r: Robot) {
    this.phase = 'won'; this.wonT = 4.5; this.score += Math.ceil(this.time) * BOSS_SECOND;
    this.wreck = { x: r.x, z: r.z, a: r.a };
    this.runner = { ...this.make('normal', r.x, r.z), flee: 99, a: Math.atan2(r.z - this.tank.z, r.x - this.tank.x) };
  }

  // ---------- электробусы ----------
  private placeBuses() {
    const L = this.line.length, routes = this.world.map.routes ?? [], n = L ? Math.round(L / 290) : 0;
    let shift = this.rnd() * 290;
    const make = () => Array.from({ length: n }, (_, i) => {
      const b: Bus = { id: i, route: routes[i % routes.length], s: (shift + (i * L) / n) % L, v: BUS.cruise, x: 0, z: 0, a: 0, wait: 0, next: 0, horn: 0 };
      this.line.pose(b); b.next = this.nextStop(b.s);
      return b;
    });
    // у места старта в первую секунду автобуса нет, но один уже подъезжает
    for (let k = 0; k < 12; k++, shift += 25) {
      this.buses = make();
      const near = Math.min(...this.buses.map((b) => Math.hypot(b.x - this.tank.x, b.z - this.tank.z)));
      if (near > 35 && near < 90) break;
    }
  }
  private nextStop(s: number) {
    let best = Infinity, res = -1;
    for (const q of this.line.stops) { const d = this.line.ahead(s + 1, q); if (d < best) { best = d; res = q; } }
    return res;
  }
  private moveBuses(dt: number) {
    const t = this.tank, near = [1.5, -1.5].map((s) => [t.x + Math.cos(t.a) * s, t.z + Math.sin(t.a) * s]);
    for (const b of this.buses) {
      let room = Infinity, tank = false;
      for (const [x, z] of near) {
        const [u, v] = inBus(b, x, z);
        if (u > BUS.half - 1 && u < 40 && Math.abs(v) < BUS.wide + 2.1) { const d = u - BUS.half - 3; if (d < room) { room = d; tank = true; } }
      }
      for (const o of this.buses) if (o !== b) { const d = this.line.ahead(b.s, o.s) - BUS.half * 2 - 3; if (d < 40 && d < room) { room = d; tank = false; } }
      const stop = b.next < 0 ? Infinity : this.line.ahead(b.s, b.next);
      if (b.wait > 0) { b.wait -= dt; b.v = 0; if (b.wait <= 0) b.next = this.nextStop(b.s + 2); }
      else {
        if (stop < 0.6 || stop > this.line.length - 3) { b.wait = 4; b.v = 0; continue; }
        const safe = Math.min(BUS.cruise, Math.sqrt(2 * 3.5 * Math.max(0, Math.min(room, stop))) + (stop < room ? 0.4 : 0));
        b.v += clamp(safe - b.v, -9 * dt, 1.8 * dt);
        if (room <= 0) b.v = 0;
      }
      b.horn = Math.max(0, b.horn - dt);
      if (tank && b.v < 0.3 && b.wait <= 0 && b.horn <= 0) { b.horn = 5; this.events.push({ t: 'horn', x: b.x, z: b.z }); }
      b.s = (b.s + b.v * dt) % this.line.length;
      this.line.pose(b);
    }
  }

  // ---------- танк ----------
  /** Едущий танк давит роботов под гусеницами, броня не спасает. */
  private crush() {
    const t = this.tank, c = Math.cos(t.a), s = Math.sin(t.a);
    if (Math.abs(t.v) < 1.5) return;
    const before = this.mult;
    for (const r of this.robots) {
      const dx = r.x - t.x, dz = r.z - t.z;
      if (r.kind === 'boss') { // мопед танк таранит: урон есть, но сразу не раздавить
        if (this.ramT > 0 || Math.abs(t.v) < 4 || Math.abs(dx * c + dz * s) > 4.9 || Math.abs(dz * c - dx * s) > 2.9) continue;
        this.ramT = 1.3; r.hp -= 2; r.flash = 1; r.flee = 2.5; r.think = 0; this.streak++; t.v *= 0.6;
        const a = Math.atan2(dz, dx);
        if (r.hp > 0) this.events.push({ t: 'dent', x: r.x, z: r.z, a, kind: r.kind }); else this.scrap(r, a, true);
        continue;
      }
      if (Math.abs(dx * c + dz * s) > 3.7 || Math.abs(dz * c - dx * s) > 2.3) continue;
      r.hp = 0; this.streak++; t.v *= 0.93;
      this.scrap(r, t.v > 0 ? t.a : t.a + Math.PI, true);
    }
    this.settle(before);
  }
  private scrap(r: Robot, a: number, crush: boolean) {
    const boss = r.kind === 'boss', mult = boss ? 1 : this.mult, points = KINDS[r.kind].points * mult;
    this.score += points; this.kills++;
    this.events.push({ t: 'kill', x: r.x, z: r.z, a, kind: r.kind, points, mult, crush });
    if (boss) this.winBoss(r);
    else if (this.rnd() < 0.13 && this.bonuses.length < 4) this.dropBonus(r.x, r.z);
  }
  private settle(before: number) {
    this.robots = this.robots.filter((r) => r.hp > 0);
    this.bestMult = Math.max(this.bestMult, this.mult);
    if (this.mult > before) this.events.push({ t: 'streak', mult: this.mult });
  }

  private moveTank(dt: number, inp: Input) {
    const t = this.tank, W = this.world;
    t.rapid = Math.max(0, t.rapid - dt); t.boost = Math.max(0, t.boost - dt); t.sticky = Math.max(0, t.sticky - dt);
    t.reload = Math.max(0, t.reload - dt * (t.sticky > 0 ? 0.5 : 1)); t.recoil = Math.max(0, t.recoil - dt * 4);
    let throttle = inp.throttle, steer = inp.steer;
    if (inp.driveM > 0.15) {
      const d = wrap(inp.driveA - t.a), back = Math.abs(d) > 2.45 && t.v < 1;
      steer = clamp((back ? wrap(d + Math.PI) : d) * 2.5, -1, 1);
      throttle = back ? -inp.driveM : inp.driveM * Math.max(0, Math.cos(d));
    } else if (throttle < 0) steer = -steer; // задним ходом руль работает как у машины
    const k = (t.boost > 0 ? 1.6 : 1) * (t.sticky > 0 ? 0.45 : 1);
    const target = throttle * (throttle > 0 ? this.spec.speed : this.spec.speed * 0.57) * k;
    const rate = (Math.sign(target) !== Math.sign(t.v) && t.v ? 22 : target ? 11 : 13) * k;
    t.v += clamp(target - t.v, -rate * dt, rate * dt);
    const turn = steer * (this.spec.turn - Math.min(0.5, Math.abs(t.v) * 0.04)) * dt;
    t.a = wrap(t.a + turn);

    let nx = t.x + Math.cos(t.a) * t.v * dt, nz = t.z + Math.sin(t.a) * t.v * dt;
    // корпус — два круга, нос и корма
    let hit = false;
    for (const s of [1.5, -1.5]) {
      const ox = Math.cos(t.a) * s, oz = Math.sin(t.a) * s;
      if (W.resolve(nx + ox, nz + oz, 1.75, this.out)) { nx = this.out[0] - ox; nz = this.out[1] - oz; hit = true; }
      for (const b of this.buses) if (pushOut(b, nx + ox, nz + oz, 1.75, this.out)) {
        nx = this.out[0] - ox; nz = this.out[1] - oz; hit = true;
        if (W.resolve(nx + ox, nz + oz, 1.75, this.out)) { nx = this.out[0] - ox; nz = this.out[1] - oz; }
      }
    }
    if (W.forbidden(nx, nz)) {
      if (!W.forbidden(nx, t.z)) nz = t.z; else if (!W.forbidden(t.x, nz)) nx = t.x; else { nx = t.x; nz = t.z; }
      hit = true;
    }
    if (hit) {
      const real = ((nx - t.x) * Math.cos(t.a) + (nz - t.z) * Math.sin(t.a)) / dt;
      if (Math.abs(t.v) > 5 && Math.abs(real) < Math.abs(t.v) * 0.5) this.events.push({ t: 'bump', v: Math.abs(t.v) });
      if (Math.abs(real) < Math.abs(t.v)) t.v = real;
    }
    t.x = nx; t.z = nz;
    for (const s of [1.7, -1.7]) W.propsNear(t.x + Math.cos(t.a) * s, t.z + Math.sin(t.a) * s, 1.6, (p) => {
      this.smash(p, t.v >= 0 ? t.a : t.a + Math.PI);
      t.v *= p.kind === 'tree' ? 0.75 : p.kind === 'car' ? 0.6 : 0.9;
    });

    let aim = inp.aim;
    if (aim !== null && inp.assist) aim = this.assist(aim);
    if (aim !== null) t.turret = wrap(turnTo(t.turret, aim, 5.5 * dt));
    else t.turret = wrap(t.turret + turn);
    // выстрел ждёт, пока башня довернётся на цель, но не дольше 0,6 с
    this.trigger = inp.fire ? 0.6 : Math.max(0, this.trigger - dt);
    const ready = aim === null || Math.abs(wrap(aim - t.turret)) < 0.06;
    if (this.trigger > 0 && ready && t.reload <= 0 && this.phase !== 'won') {
      this.trigger = 0;
      t.reload = this.reloadTime; t.recoil = 1; this.shots++;
      t.v -= Math.cos(wrap(t.turret - t.a)) * 2.2;
      const a = t.turret, mx = t.x + Math.cos(a) * 4.6, mz = t.z + Math.sin(a) * 4.6;
      this.events.push({ t: 'shoot', x: mx, z: mz, a });
      // если ствол упёрся в стену, снаряд взрывается сразу
      this.shells.push({ x: t.x + Math.cos(a), z: t.z + Math.sin(a), a, left: SHELL_RANGE });
    }
  }
  private assist(a: number) {
    let best = 0.2, res = a;
    for (const r of this.robots) {
      const d = Math.hypot(r.x - this.tank.x, r.z - this.tank.z);
      if (d > 60 || d < 2) continue;
      const lead = d / SHELL_SPEED;
      const ra = Math.atan2(r.z + Math.sin(r.a) * r.v * lead - this.tank.z, r.x + Math.cos(r.a) * r.v * lead - this.tank.x);
      const diff = Math.abs(wrap(ra - a));
      if (diff < best && this.world.raycast(this.tank.x, this.tank.z, ra, d) >= d) { best = diff; res = ra; }
    }
    return res;
  }
  private smash(p: Prop, a: number) {
    if (!p.alive) return;
    this.world.breakProp(p);
    this.events.push({ t: 'break', p, a });
  }

  // ---------- снаряды ----------
  private moveShells(dt: number) {
    const tmp = [0, 0, 0];
    this.shells = this.shells.filter((s) => {
      const L = Math.min(SHELL_SPEED * dt, s.left), dx = Math.cos(s.a), dz = Math.sin(s.a);
      let d = this.world.raycast(s.x, s.z, s.a, L);
      for (const b of this.buses) d = Math.min(d, rayBus(b, s.x, s.z, dx, dz, L));
      let boom = d < L;
      for (const r of this.robots) {
        const q = nearSeg(r.x, r.z, s.x, s.z, s.x + dx * d, s.z + dz * d, tmp);
        if (q < 1.25 ** 2) { d *= tmp[2]; boom = true; }
      }
      this.world.propsNear(s.x + (dx * d) / 2, s.z + (dz * d) / 2, d / 2 + 1, (p) => {
        if (p.kind === 'fence' || p.kind === 'bench') return; // низкие заборы и скамейки снаряд перелетает
        if (nearSeg(p.x, p.z, s.x, s.z, s.x + dx * d, s.z + dz * d, tmp) < (p.kind === 'car' || p.kind === 'stop' ? 1.2 : 0.3)) { d *= tmp[2]; boom = true; }
      });
      s.x += dx * d; s.z += dz * d; s.left -= d;
      if (boom || s.left <= 0.01) { this.explode(s.x, s.z, s.a); return false; }
      return true;
    });
  }
  private explode(x: number, z: number, a: number) {
    this.events.push({ t: 'explode', x, z, big: true });
    this.world.propsNear(x, z, 2.4, (p) => this.smash(p, Math.atan2(p.z - z, p.x - x)));
    let any = false;
    const before = this.mult;
    for (const r of this.robots) {
      if ((r.x - x) ** 2 + (r.z - z) ** 2 > this.spec.splash ** 2) continue;
      any = true; r.hp -= this.spec.damage; r.flash = 1;
      this.streak++;
      const away = r.x === x && r.z === z ? a : Math.atan2(r.z - z, r.x - x);
      if (r.hp > 0) { this.events.push({ t: 'dent', x: r.x, z: r.z, a: away, kind: r.kind }); r.flee = 3; r.think = 0; continue; }
      this.scrap(r, away, false);
    }
    if (!any && this.phase !== 'won') { if (this.streak >= 3) this.events.push({ t: 'lost' }); this.streak = 0; }
    this.settle(before);
  }

  // ---------- бонусы ----------
  private dropBonus(x: number, z: number) {
    const r = this.rnd();
    this.bonuses.push({ id: this.ids++, kind: r < 0.4 ? 'rapid' : r < 0.7 ? 'boost' : 'time', x, z, left: 22 });
  }
  private updateBonuses(dt: number) {
    const t = this.tank;
    this.bonusT -= dt;
    if (this.bonusT <= 0) {
      this.bonusT = 26 + this.rnd() * 10;
      const s = this.bonuses.length < 3 && this.world.randomSpot(this.rnd, t.x, t.z, 18, 50);
      if (s) this.dropBonus(s[0], s[1]);
    }
    this.bonuses = this.bonuses.filter((b) => {
      b.left -= dt;
      if ((b.x - t.x) ** 2 + (b.z - t.z) ** 2 < 3.6 ** 2) {
        if (b.kind === 'rapid') { t.rapid = BONUS_TIME; t.reload = Math.min(t.reload, this.reloadTime); }
        else if (b.kind === 'boost') t.boost = BONUS_TIME;
        else this.time += 15;
        this.events.push({ t: 'bonus', kind: b.kind, x: b.x, z: b.z });
        return false;
      }
      return b.left > 0;
    });
  }

  // ---------- роботы ----------
  private moveRobot(r: Robot, dt: number) {
    const K = KINDS[r.kind], T = this.tank, W = this.world, boss = r.kind === 'boss';
    r.flash = Math.max(0, r.flash - dt * 4);
    const dx = r.x - T.x, dz = r.z - T.z, dist = Math.hypot(dx, dz);
    if (dist < K.scare) r.flee = Math.max(r.flee, 1.6);
    r.flee = Math.max(0, r.flee - dt); r.think -= dt; r.wait = Math.max(0, r.wait - dt);
    let want = r.a, speed = 0;
    if (r.flee > 0) {
      if (r.think <= 0) { r.think = 0.22 + this.rnd() * 0.12; r.fleeA = this.fleeDir(r, dist); r.path = []; }
      want = r.fleeA; speed = K.run;
    } else {
      if (r.wp >= r.path.length && r.wait <= 0 && r.think <= 0) {
        r.think = 0.5;
        // главный доставщик кружит вокруг танка, остальные разъезжают по своим делам
        const s = boss ? W.randomSpot(this.rnd, T.x, T.z, 16, 36) : W.randomSpot(this.rnd, r.x, r.z, 18, 60);
        if (s) { r.path = findPath(W, r.x, r.z, s[0], s[1]); r.wp = 0; }
      }
      if (r.wp < r.path.length) {
        const px = r.path[r.wp], pz = r.path[r.wp + 1];
        if ((px - r.x) ** 2 + (pz - r.z) ** 2 < 1.7) { r.wp += 2; if (r.wp >= r.path.length) r.wait = boss ? 0 : 0.4 + this.rnd() * 1.6; }
        want = Math.atan2(pz - r.z, px - r.x); speed = K.walk;
      }
    }
    r.a = wrap(turnTo(r.a, want, (r.flee > 0 ? 7 : 4) * dt));
    const facing = Math.max(0.15, Math.cos(wrap(want - r.a)));
    r.v += clamp(speed * facing - r.v, -14 * dt, 9 * dt);
    let nx = r.x + Math.cos(r.a) * r.v * dt, nz = r.z + Math.sin(r.a) * r.v * dt;
    // расходимся с деревьями, скамейками, соседями и корпусом танка
    W.propsNear(nx, nz, 0.7, (p) => {
      if (p.kind === 'fence') return;
      const ex = nx - p.x, ez = nz - p.z, d = Math.hypot(ex, ez) || 1, k = (p.r + 0.7 - d) / d;
      // чуть вбок, чтобы не упираться лбом
      nx += ex * k - ez * k * 0.7; nz += ez * k + ex * k * 0.7;
    });
    for (const o of this.robots) if (o !== r) {
      const ex = nx - o.x, ez = nz - o.z, d2 = ex * ex + ez * ez;
      if (d2 < 3.2 && d2 > 1e-4) { const d = Math.sqrt(d2), k = ((1.8 - d) / d) * 0.25; nx += ex * k; nz += ez * k; }
    }
    // стоящий танк робот объезжает, от едущего должен успеть убежать
    if (Math.abs(T.v) < 1.5 || boss) for (const s of [1.6, -1.6]) {
      const ex = nx - (T.x + Math.cos(T.a) * s), ez = nz - (T.z + Math.sin(T.a) * s), d = Math.hypot(ex, ez) || 1;
      if (d < 2.7) { nx += (ex / d) * (2.7 - d); nz += (ez / d) * (2.7 - d); }
    }
    for (const b of this.buses) if (pushOut(b, nx, nz, 1, this.out)) { nx = this.out[0]; nz = this.out[1]; }
    if (W.resolve(nx, nz, 0.8, this.out)) { nx = this.out[0]; nz = this.out[1]; }
    if (!W.walkable(nx, nz) && W.walkable(r.x, r.z)) {
      if (W.walkable(nx, r.z)) nz = r.z; else if (W.walkable(r.x, nz)) nx = r.x; else { nx = r.x; nz = r.z; r.v *= 0.5; }
    }
    r.x = nx; r.z = nz;
    r.stuck += dt;
    if (r.stuck > 1) {
      const moved = Math.hypot(r.x - r.px, r.z - r.pz);
      if (moved < 0.5 && speed) { r.path = []; r.wp = 0; r.think = 0; r.fleeA = this.rnd() * TAU; }
      r.stuck = 0; r.px = r.x; r.pz = r.z;
    }
  }
  /** Куда бежать: перебор 16 направлений, важны простор и удаление от танка. */
  private fleeDir(r: Robot, dist: number): number {
    const T = this.tank, W = this.world;
    const lead = 0.5, tx = T.x + Math.cos(T.a) * T.v * lead, tz = T.z + Math.sin(T.a) * T.v * lead;
    let best = -Infinity, res = r.a;
    for (let i = 0; i < 16; i++) {
      const a = r.a + (i * TAU) / 16, ca = Math.cos(a), sa = Math.sin(a);
      const free = sightClear(W, r.x, r.z, r.x + ca * 12, r.z + sa * 12, 12);
      const d = Math.min(free, 9);
      const gain = Math.hypot(r.x + ca * d - tx, r.z + sa * d - tz) - dist;
      const c = W.at(r.x + ca * d, r.z + sa * d);
      const s = gain + free * 0.55 - Math.abs(wrap(a - r.a)) * 0.9 + (c & C.WALK ? 0.8 : 0) - (free < 2.5 ? 8 : 0) + this.rnd() * 0.6;
      if (s > best) { best = s; res = a; }
    }
    return res;
  }
}
