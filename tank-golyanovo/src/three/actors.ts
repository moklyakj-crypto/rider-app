import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { type Fx, SKIN } from '../fx';
import type { BonusKind, Game, RobotKind } from '../sim/game';
import { box, cyl, merge, part, Pool, slab } from './parts';

function tankParts() {
  const track = (z: number) => [
    slab([[-3.1, 0.55], [-2.6, 0.08], [2.6, 0.08], [3.15, 0.6], [2.8, 1.05], [-2.8, 1.05]], 0.9, '#2f322e', 0).translate(0, 0, z),
    ...[-2.2, -1.32, -0.44, 0.44, 1.32, 2.2].map((x) => cyl(0.38, 0.38, 0.95, 8, '#6d7168', x, 0.48, z, [Math.PI / 2, 0, 0])),
  ];
  const hull = merge([...track(1.28), ...track(-1.28),
    slab([[-2.95, 0.7], [-2.75, 1.45], [1.7, 1.45], [3, 0.95], [2.6, 0.55], [-2.7, 0.5]], 2, '#64793f'),
    box(5, 0.09, 3.6, '#74894f', -0.3, 1.14, 0), box(1.5, 0.14, 1.5, '#4c5c31', -1.8, 1.5, 0),
    ...[-2.2, -1.8, -1.4].map((x) => box(0.16, 0.1, 1.4, '#39462a', x, 1.6, 0)),
    cyl(0.17, 0.17, 0.14, 8, '#fff4c4', 2.62, 1.15, 0.95, [0, 0, -1.2]), cyl(0.17, 0.17, 0.14, 8, '#fff4c4', 2.62, 1.15, -0.95, [0, 0, -1.2]),
    box(0.1, 0.2, 0.35, '#d6341f', -2.92, 1.1, 1.2), box(0.1, 0.2, 0.35, '#d6341f', -2.92, 1.1, -1.2)]);
  const turret = merge([
    part(new THREE.CylinderGeometry(1.05, 1.55, 0.85, 8), '#6f8449', [-0.2, 1.9, 0], [0, Math.PI / 8, 0], [1.12, 1, 0.92]),
    cyl(0.42, 0.46, 0.3, 8, '#55683a', -0.55, 2.45, 0.42), box(0.5, 0.5, 0.75, '#55683a', 1.05, 1.95, 0),
    box(1, 0.5, 1.7, '#5d7040', -1.6, 1.9, 0), cyl(0.02, 0.03, 1.9, 4, '#22261d', -1.3, 3.2, -0.6)]);
  const barrel = merge([cyl(0.13, 0.17, 3.2, 8, '#55683a', 2.7, 2, 0, [0, 0, -Math.PI / 2]), cyl(0.23, 0.23, 0.6, 8, '#465630', 4.2, 2, 0, [0, 0, -Math.PI / 2])]);
  return { hull, turret, barrel };
}
function robotGeo(k: RobotKind) {
  const s = SKIN[k], g: THREE.BufferGeometry[] = [];
  for (const x of [-0.66, 0, 0.66]) for (const z of [-0.6, 0.6]) g.push(cyl(0.27, 0.27, 0.2, 8, '#26292f', x, 0.27, z, [Math.PI / 2, 0, 0]), cyl(0.12, 0.12, 0.22, 6, '#a4abb5', x, 0.27, z, [Math.PI / 2, 0, 0]));
  g.push(slab([[-0.95, 0.42], [-1, 0.95], [-0.8, 1.08], [0.72, 1.08], [1, 0.72], [0.95, 0.42]], 1.02, s.body), box(1.2, 0.12, 0.86, s.lid, -0.15, 1.14, 0), box(0.2, 0.07, 0.4, '#30343c', -0.15, 1.23, 0));
  for (const z of [-0.34, 0.34]) g.push(cyl(0.13, 0.13, 0.1, 8, '#fff8d2', 0.98, 0.62, z, [0, 0, -Math.PI / 2]), box(0.06, 0.14, 0.2, '#e5383b', -0.99, 0.66, z));
  g.push(cyl(0.025, 0.035, 1.5, 4, '#30343c', -0.82, 1.75, 0.38), part(new THREE.ConeGeometry(0.3, 0.72, 3), s.flag, [-1.2, 2.28, 0.38], [0, 0, Math.PI / 2], [1, 1, 0.16]));
  if (k === 'armor') g.push(box(1.7, 0.34, 0.1, '#55606e', 0, 0.75, 0.56), box(1.7, 0.34, 0.1, '#55606e', 0, 0.75, -0.56), box(0.12, 0.42, 1.1, '#55606e', 0.98, 0.95, 0));
  if (k === 'fast') g.push(box(1.7, 0.1, 1.05, '#ffffff', 0, 0.78, 0), box(0.12, 0.3, 1.1, s.lid, -0.95, 1.3, 0));
  return merge(g);
}
function icon(kind: BonusKind) {
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; const c = cv.getContext('2d')!;
  c.fillStyle = '#fff'; c.fillRect(0, 0, 128, 128); c.fillStyle = { rapid: '#ff8a1e', boost: '#2f7dd6', time: '#2f9d62' }[kind]; c.fillRect(9, 9, 110, 110);
  c.fillStyle = c.strokeStyle = '#fff'; c.lineWidth = 13;
  if (kind === 'time') { c.font = '700 62px Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('+15', 64, 68); }
  else if (kind === 'boost') for (const x of [32, 64]) { c.beginPath(); c.moveTo(x, 32); c.lineTo(x + 30, 64); c.lineTo(x, 96); c.stroke(); }
  else for (const x of [36, 64, 92]) { c.beginPath(); c.moveTo(x - 9, 98); c.lineTo(x - 9, 52); c.quadraticCurveTo(x, 18, x + 9, 52); c.lineTo(x + 9, 98); c.fill(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
}

/** Электробус: синий кузов, тёмные стёкла, батареи на крыше, оранжевое табло. */
function busGeo() {
  const blue = '#1668d8', dark = '#1a2530', g = [box(12, 1.05, 2.55, blue, 0, 0.95, 0), box(11.9, 1.25, 2.5, dark, 0, 2, 0), box(12, 0.4, 2.55, blue, 0, 2.8, 0),
    box(4.6, 0.36, 2, '#e9eef4', -2.6, 3.18, 0), box(2.6, 0.3, 1.9, '#d5dde6', 2.6, 3.15, 0), box(0.5, 0.5, 1.5, '#39424d', 0.35, 3.25, 0), box(12.02, 0.1, 2.57, '#ffffff', 0, 1.42, 0)];
  for (const z of [1.26, -1.26]) for (const x of [-5.6, -3.4, -1.3, 0.8, 2.9]) g.push(box(0.12, 1.25, 0.06, blue, x, 2, z));
  for (const x of [4.9, 0.1, -4.4]) g.push(box(1.25, 2.1, 0.05, '#2a3947', x, 1.65, 1.29), box(0.05, 2.1, 0.07, '#e9eef4', x, 1.65, 1.3)); // двери справа
  for (const x of [3.5, -3.1]) g.push(cyl(0.48, 0.48, 2.6, 10, '#15181c', x, 0.48, 0, [Math.PI / 2, 0, 0]), cyl(0.26, 0.26, 2.64, 8, '#b9c0c8', x, 0.48, 0, [Math.PI / 2, 0, 0]));
  g.push(box(0.06, 1.5, 2.3, '#22313d', 6, 1.95, 0), box(0.06, 0.9, 2, '#22313d', -6, 2.1, 0));
  for (const z of [0.95, -0.95]) g.push(box(0.08, 0.2, 0.42, '#fff6d2', 6, 0.85, z), box(0.08, 0.36, 0.2, '#d6291f', -6, 0.95, z), box(0.5, 0.36, 0.1, dark, 6.15, 2.2, z * 1.42));
  return merge(g);
}
function busBoard(route: string) {
  const cv = document.createElement('canvas'), c = cv.getContext('2d')!; cv.width = 256; cv.height = 128;
  c.fillStyle = '#0c0f13'; c.fillRect(0, 0, 256, 64); c.fillStyle = '#ffae1a'; c.font = '700 54px "Arial Narrow", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(route, 128, 35);
  c.fillStyle = '#1668d8'; c.fillRect(0, 64, 256, 64); c.fillStyle = '#fff'; c.font = '700 38px "Arial Narrow", Arial, sans-serif'; c.fillText('электробус', 128, 97);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const plane = (w: number, h: number, ry: number, x: number, y: number, z: number, low: boolean) => {
    const g = new THREE.PlaneGeometry(w, h), uv = g.getAttribute('uv'); for (let i = 0; i < 4; i++) uv.setY(i, uv.getY(i) / 2 + (low ? 0 : 0.5));
    return g.rotateY(ry).translate(x, y, z);
  };
  const H = Math.PI / 2, geo = mergeGeometries([plane(2, 0.5, H, 6.05, 2.78, 0, false), plane(1.4, 0.4, -H, -6.05, 2.8, 0, false), plane(1.5, 0.38, 0, 2.6, 2.8, 1.31, false), plane(1.5, 0.38, Math.PI, 2.6, 2.8, -1.31, false),
    plane(3, 0.6, 0, -1.9, 0.95, 1.31, true), plane(3, 0.6, Math.PI, 0.3, 0.95, -1.31, true)])!;
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: t }));
}

/** Всё, что движется: танк, роботы, снаряды, бонусы, частицы. */
export class Actors {
  readonly group = new THREE.Group();
  private hull: THREE.Group; private turret = new THREE.Group(); private barrel: THREE.Mesh;
  private jets: THREE.Mesh[] = [];
  private robots: Record<RobotKind, Pool>;
  private beams: Pool; private shells: Pool; private rings: Pool; private scorch: Pool; private tracks: Pool;
  private smoke: Pool; private glow: Pool; private cubes: Pool; private discs: Pool; private bags: Pool; private aim: THREE.Mesh;
  private crates: { m: THREE.Mesh; beam: THREE.Mesh; kind: BonusKind }[] = [];
  private light = new THREE.PointLight('#ffb84d', 0, 34, 1.6);
  private flash: THREE.Mesh;
  private trail: { x: number; z: number; a: number }[] = [];
  private buses: THREE.Group[] = []; private busGeo = busGeo(); private busMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  private t = 0; private tilt = 0; private lastV = 0;

  constructor() {
    const solid = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), plain = new THREE.MeshLambertMaterial({ flatShading: true });
    const g = this.group, { hull, turret, barrel } = tankParts();
    const mk = (geo: THREE.BufferGeometry) => { const m = new THREE.Mesh(geo, solid); m.castShadow = m.receiveShadow = true; return m; };
    this.hull = new THREE.Group(); this.hull.rotation.order = 'YZX'; this.hull.add(mk(hull)); this.barrel = mk(barrel); this.turret.add(mk(turret), this.barrel);
    const cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const c = cv.getContext('2d')!;
    c.fillStyle = '#f4f1e8'; c.font = '700 60px "Arial Narrow", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('107', 64, 35);
    const num = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false });
    for (const s of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5), num); m.position.set(-1.6, 1.92, 0.87 * s); m.rotation.y = s > 0 ? 0 : Math.PI; this.turret.add(m); }
    const back = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.55), num); back.position.set(-2.12, 1.92, 0); back.rotation.y = -Math.PI / 2; this.turret.add(back);
    for (const z of [-0.6, 0.6]) { const j = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.6, 6).rotateZ(Math.PI / 2).translate(-0.8, 0, 0), new THREE.MeshBasicMaterial({ color: '#ff9f1c' })); j.position.set(-2.9, 0.95, z); this.hull.add(j); this.jets.push(j); }
    g.add(this.hull, this.turret);

    this.robots = { normal: new Pool(g, robotGeo('normal'), solid, 48, true), fast: new Pool(g, robotGeo('fast'), solid, 48, true), armor: new Pool(g, robotGeo('armor'), solid, 48, true) };
    const soft = (color: string, opacity: number, add = false) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
    const cone = new THREE.BufferGeometry(); cone.setAttribute('position', new THREE.Float32BufferAttribute([0.9, 0, -0.35, 4.8, 0, -1.6, 4.8, 0, 1.6, 0.9, 0, -0.35, 4.8, 0, 1.6, 0.9, 0, 0.35], 3));
    this.tracks = new Pool(g, new THREE.PlaneGeometry(0.42, 0.8).rotateX(-Math.PI / 2), soft('#2b2823', 0.26), 380); this.tracks.mesh.renderOrder = -4;
    this.scorch = new Pool(g, new THREE.CircleGeometry(1, 9).rotateX(-Math.PI / 2), soft('#221d1a', 0.45), 64); this.scorch.mesh.renderOrder = -4;
    this.beams = new Pool(g, cone, soft('#fff0aa', 0.22), 60); this.beams.mesh.renderOrder = -3;
    this.rings = new Pool(g, new THREE.RingGeometry(0.82, 1, 24).rotateX(-Math.PI / 2), soft('#fff6d6', 0.75), 8);
    this.shells = new Pool(g, new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), 16);
    this.glow = new Pool(g, new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial(), 140);
    this.smoke = new Pool(g, new THREE.IcosahedronGeometry(1, 1), new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.78, depthWrite: false, flatShading: true }), 160);
    this.cubes = new Pool(g, new THREE.BoxGeometry(1, 1, 1), plain, 420, true);
    this.discs = new Pool(g, new THREE.CylinderGeometry(1, 1, 1, 10), plain, 260);
    this.bags = new Pool(g, new THREE.CylinderGeometry(0.75, 0.95, 1.7, 4), plain, 90, true);
    for (const kind of ['rapid', 'boost', 'time'] as const) for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshLambertMaterial({ map: icon(kind), emissive: '#fff', emissiveMap: icon(kind), emissiveIntensity: 0.35 })), color = { rapid: '#ff8a1e', boost: '#4b9bff', time: '#45d487' }[kind];
      const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.5, 26, 12, 1, true).translate(0, 13, 0), soft(color, 0.2)); m.castShadow = true; m.visible = beam.visible = false; g.add(m, beam); this.crates.push({ m, beam, kind });
    }
    this.flash = new THREE.Mesh(merge([part(new THREE.ConeGeometry(0.75, 3.2, 6), '#ffd23f', [1.5, 0, 0], [0, 0, -Math.PI / 2]), part(new THREE.OctahedronGeometry(1), '#fff6cf', [0.2, 0, 0], [0, 0, 0], [0.7, 1.1, 1.1])]), new THREE.MeshBasicMaterial({ vertexColors: true })); g.add(this.flash, this.light);
    this.aim = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.22).rotateX(-Math.PI / 2).translate(0.5, 0, 0), soft('#ffffff', 0.38)); this.aim.renderOrder = -2; g.add(this.aim);
  }

  reset() { this.trail = []; }

  update(g: Game, fx: Fx, dt: number) {
    this.t += dt;
    const T = g.tank, t = this.t;
    // корпус клюёт носом при разгоне, торможении и выстреле
    if (dt) { const acc = (T.v - this.lastV) / dt; this.lastV = T.v; this.tilt += (THREE.MathUtils.clamp(acc * 0.0045, -0.07, 0.07) - this.tilt) * Math.min(1, dt * 7); }
    const kick = T.recoil * T.recoil * 0.05, rel = T.turret - T.a, bob = Math.abs(T.v) > 0.5 ? Math.sin(t * 24) * 0.018 : Math.sin(t * 40) * 0.006;
    this.hull.position.set(T.x, bob, T.z); this.hull.rotation.set(Math.sin(rel) * kick * -0.8, -T.a, this.tilt + Math.cos(rel) * kick);
    this.turret.position.set(T.x, bob, T.z); this.turret.rotation.y = -T.turret; this.barrel.position.x = -T.recoil * T.recoil * 0.9;
    for (const j of this.jets) { j.visible = T.boost > 0; j.scale.setScalar(0.8 + Math.sin(t * 55 + j.position.z) * 0.25); }
    const last = this.trail[this.trail.length - 1];
    if (!last || (last.x - T.x) ** 2 + (last.z - T.z) ** 2 > 0.7) { this.trail.push({ x: T.x, z: T.z, a: T.a }); if (this.trail.length > 190) this.trail.shift(); }
    this.tracks.begin(); for (const p of this.trail) for (const s of [1.28, -1.28]) this.tracks.add(p.x - Math.sin(p.a) * s, 0.03, p.z + Math.cos(p.a) * s, 0, -p.a, 0, 1, 1, 1); this.tracks.end();
    const free = g.world.raycast(T.x, T.z, T.turret, 60); this.aim.visible = free > 6;
    this.aim.position.set(T.x + Math.cos(T.turret) * 5, 0.06, T.z + Math.sin(T.turret) * 5); this.aim.rotation.y = -T.turret; this.aim.scale.set(Math.max(0.1, free - 5), 1, 1);

    for (const b of g.buses) {
      let m = this.buses[b.id];
      if (!m) { // состав автобусов одинаков в каждой игре, модель делается один раз
        m = new THREE.Group(); const body = new THREE.Mesh(this.busGeo, this.busMat); body.castShadow = body.receiveShadow = true;
        m.add(body, busBoard(b.route)); this.group.add(m); this.buses[b.id] = m;
      }
      m.position.set(b.x, b.v > 0.3 ? Math.sin(t * 9 + b.id) * 0.012 : 0, b.z); m.rotation.y = -b.a;
      m.visible = (b.x - T.x) ** 2 + (b.z - T.z) ** 2 < 300 ** 2;
    }
    for (const p of Object.values(this.robots)) p.begin();
    this.beams.begin();
    for (const r of g.robots) {
      const k = r.kind === 'armor' ? 1.45 : r.kind === 'fast' ? 1.12 : 1.25, hurt = r.kind === 'armor' ? 0.5 + r.hp / 6 : 1;
      const col = r.flash > 0.3 ? new THREE.Color(3, 3, 3) : new THREE.Color(hurt, hurt, hurt);
      this.robots[r.kind].add(r.x, Math.abs(Math.sin(t * 14 + r.id)) * Math.min(0.08, r.v * 0.015), r.z, 0, -r.a, Math.sin(t * 11 + r.id) * 0.02 * Math.min(3, r.v), k, k, k, col);
      this.beams.add(r.x, 0.05, r.z, 0, -r.a, 0, k, 1, k);
    }
    for (const p of Object.values(this.robots)) p.end();
    this.beams.end();

    this.shells.begin(); for (const s of g.shells) { const c = Math.cos(s.a), n = Math.sin(s.a), y = 0.9 + Math.min(1.1, s.left / 60); this.shells.add(s.x - c * 2, y, s.z - n * 2, 0, -s.a, 0, 4.4, 0.12, 0.12, '#ffb52e'); this.shells.add(s.x, y, s.z, 0, -s.a, 0, 0.9, 0.3, 0.3, '#fffbe6'); } this.shells.end();
    this.flash.visible = !!fx.flash;
    if (fx.flash) { this.flash.position.set(fx.flash.x + Math.cos(fx.flash.a) * 0.3, 2, fx.flash.z + Math.sin(fx.flash.a) * 0.3); this.flash.rotation.y = -fx.flash.a; this.flash.scale.setScalar(1 + fx.flash.t * 6); }
    const boom = fx.rings[fx.rings.length - 1];
    if (fx.flash) { this.light.position.set(fx.flash.x, 3, fx.flash.z); this.light.intensity = 220; } else if (boom) { this.light.position.set(boom.x, 3, boom.z); this.light.intensity = 520 * (1 - boom.t / 0.4); } else this.light.intensity = 0;
    this.rings.begin(); for (const r of fx.rings) { const q = r.t / 0.4, s = r.r * (0.3 + q * 0.9); this.rings.add(r.x, 0.3, r.z, 0, 0, 0, s, 1, s); } this.rings.end();
    this.scorch.begin(); fx.scorch.forEach((s, i) => this.scorch.add(s.x, 0.035, s.z, 0, i, 0, s.r * 1.2, 1, s.r * 1.2)); this.scorch.end();

    const used = new Set<object>();
    for (const c of this.crates) c.m.visible = c.beam.visible = false;
    for (const b of g.bonuses) {
      const c = this.crates.find((q) => q.kind === b.kind && !used.has(q)); if (!c) continue;
      used.add(c); const on = b.left > 4 || Math.sin(t * 14) > -0.2;
      c.m.visible = on; c.beam.visible = true; c.m.position.set(b.x, 1.7 + Math.sin(t * 3 + b.id) * 0.25, b.z); c.m.rotation.y = t * 1.6; c.beam.position.set(b.x, 0, b.z);
    }
    this.bits(fx);
  }

  private bits(fx: Fx) {
    const { smoke, glow, cubes, discs, bags } = this, all = [smoke, glow, cubes, discs, bags];
    for (const p of all) p.begin();
    for (const b of fx.bits) {
      const q = b.t / b.max, end = Math.min(1, (1 - q) * 5), air = b.h > 0.05 ? b.r : 0, s = b.s;
      switch (b.k) {
        case 'smoke': { const k = s * (0.45 + q * 0.75) * end; smoke.add(b.x, b.h + 0.8, b.z, b.r * 0.2, b.r * 0.1, 0, k, k, k, b.c); break; }
        case 'fire': { const k = s * (1.1 - q); glow.add(b.x, b.h + 0.5, b.z, b.r, b.r, 0, k, k, k, b.c); break; }
        case 'spark': glow.add(b.x, b.h + 0.4, b.z, 0, 0, 0, s, s, s, b.c); break;
        case 'leaf': cubes.add(b.x, b.h + 1.5 * (1 - q), b.z, b.r, b.r, 0, s * end, 0.06, s * end, b.c); break;
        case 'plank': cubes.add(b.x, b.h + 0.08, b.z, air, b.r, 0, s * 1.8 * end, 0.1, 0.16, b.c); break;
        case 'plate': cubes.add(b.x, b.h + 0.08, b.z, air, b.r, air, s * 1.7 * end, 0.12, s * 1.1 * end, b.c); break;
        case 'wheel': discs.add(b.x, b.h + 0.12, b.z, air, b.r, 0, s * end, 0.22, s * end, b.c); break;
        case 'box': { const k = s * 1.4 * end; cubes.add(b.x, b.h + k * 0.35, b.z, air, b.r, 0, k, k * 0.7, k * 0.8, b.c); cubes.add(b.x, b.h + k * 0.35, b.z, air, b.r, 0, k * 0.2, k * 0.72, k * 0.82, '#f3e3c0'); break; }
        case 'pizza': cubes.add(b.x, b.h + 0.08, b.z, air, b.r, 0, 1.7 * end, 0.14, 1.7 * end, b.c); discs.add(b.x, b.h + 0.18, b.z, air, b.r, 0, 0.72 * end, 0.08, 0.72 * end, '#d9822b'); discs.add(b.x, b.h + 0.21, b.z, air, b.r, 0, 0.6 * end, 0.08, 0.6 * end, '#f7c948'); break;
        case 'slice': discs.add(b.x, b.h + 0.06, b.z, air, b.r, 0, s * 0.8 * end, 0.07, s * 0.45 * end, b.c); break;
        case 'bag': { const k = s * 0.8 * end; bags.add(b.x, b.h + k * 0.8, b.z, air, b.r, 0, k, k, k * 0.7, b.c); break; }
      }
    }
    for (const p of all) p.end();
  }
}
