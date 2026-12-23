import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { type Fx, SKIN } from '../fx';
import type { BonusKind, Game, RobotKind } from '../sim/game';
import { type TankKind, TANKS } from '../sim/tanks';
import { box, cyl, merge, part, Pool, slab } from './parts';

interface TankModel { hull: THREE.BufferGeometry; turret: THREE.BufferGeometry; barrel: THREE.BufferGeometry; /** надпись на башне: x, y, отступ вбок, корма */ num: [number, number, number, number] }
const wheels = (xs: number[], r: number, z: number, color = '#6d7168') => xs.flatMap((x) => [cyl(r, r, 0.95, 10, color, x, r + 0.08, z, [Math.PI / 2, 0, 0]), cyl(r * 0.4, r * 0.4, 1, 6, '#3a3e37', x, r + 0.08, z, [Math.PI / 2, 0, 0])]);
const track = (z: number, top: number, w = 0.9) => slab([[-3.1, 0.6], [-2.55, 0.06], [2.5, 0.06], [3.1, 0.62], [2.75, top], [-2.75, top]], w, '#2f322e').translate(0, 0, z);
const gun = (r: number, from: number, to: number, y: number, color: string) => cyl(r * 0.85, r, to - from, 10, color, (from + to) / 2, y, 0, [0, 0, -Math.PI / 2]);
const lamps = (x: number, y: number, z: number) => [z, -z].flatMap((q) => [cyl(0.16, 0.16, 0.14, 8, '#fff4c4', x, y, q, [0, 0, -1.3]), box(0.1, 0.18, 0.32, '#d6341f', -2.95, 1.1, q * 1.2)]);

/** Т-34-85: наклонная броня, пять больших катков, бочки по бортам, литая башня. */
function t34(): TankModel {
  const G = '#5c6f3a', L = '#6d8246', D = '#47562d';
  return {
    hull: merge([track(1.25, 1.1), track(-1.25, 1.1), ...wheels([-2.05, -1.02, 0, 1.02, 2.05], 0.46, 1.25), ...wheels([-2.05, -1.02, 0, 1.02, 2.05], 0.46, -1.25),
      slab([[-3, 0.75], [-2.55, 1.55], [1.35, 1.55], [3, 0.8], [2.6, 0.5], [-2.7, 0.5]], 2.1, G), ...[1.2, -1.2].map((z) => part(new THREE.BoxGeometry(4.6, 0.08, 0.75), L, [-0.5, 1.3, z], [z > 0 ? 0.45 : -0.45, 0, 0])),
      box(0.9, 0.08, 0.7, D, 1.85, 1.36, 0.4, [0, 0, -0.42]), part(new THREE.SphereGeometry(0.24, 8, 5), D, [2.1, 1.22, -0.5]), ...[-2.2, -1.75].map((x) => box(0.16, 0.08, 1.3, D, x, 1.6, 0)),
      ...[1.42, -1.42].flatMap((z) => [cyl(0.24, 0.24, 1.15, 9, L, -1.9, 1.5, z, [0, 0, Math.PI / 2]), cyl(0.24, 0.24, 1.15, 9, L, -0.5, 1.5, z, [0, 0, Math.PI / 2])]), ...lamps(2.5, 1.2, 0.8)]),
    turret: merge([part(new THREE.CylinderGeometry(0.95, 1.35, 0.95, 6), L, [-0.05, 2.02, 0], [0, 0, 0], [1.35, 1, 0.92]), box(0.55, 0.6, 0.9, D, 1.25, 2, 0), cyl(0.36, 0.4, 0.32, 9, G, -0.4, 2.6, 0.38), cyl(0.3, 0.3, 0.1, 8, D, 0.35, 2.52, -0.35),
      ...[-0.85, -1.15].map((x) => part(new THREE.SphereGeometry(0.17, 7, 4), D, [x, 2.5, -0.1])), cyl(0.02, 0.03, 1.9, 4, '#22261d', -0.95, 3.3, -0.55)]),
    barrel: merge([gun(0.15, 1.3, 4.1, 2, G), cyl(0.24, 0.28, 0.7, 8, D, 1.6, 2, 0, [0, 0, -Math.PI / 2])]), num: [-0.15, 2.05, 1.15, 1.72],
  };
}
/** Т-55А: приплюснутая круглая башня, просвет за первым катком, длинный ствол с утолщением у дула. */
function t55(): TankModel {
  const G = '#64793f', L = '#74894f', D = '#4c5c31', xs = [-2.15, -1.2, -0.25, 0.7, 2.1];
  return {
    hull: merge([track(1.28, 1.05), track(-1.28, 1.05), ...wheels(xs, 0.42, 1.28), ...wheels(xs, 0.42, -1.28), slab([[-2.95, 0.7], [-2.75, 1.45], [1.7, 1.45], [3, 0.95], [2.6, 0.55], [-2.7, 0.5]], 2, G),
      box(5.4, 0.09, 3.6, L, -0.2, 1.14, 0), box(1.5, 0.14, 1.5, D, -1.8, 1.5, 0), ...[-2.2, -1.8, -1.4].map((x) => box(0.16, 0.1, 1.4, '#39462a', x, 1.6, 0)), box(1.6, 0.3, 0.5, D, -0.9, 1.33, 1.5), box(1.2, 0.3, 0.5, D, 0.9, 1.33, 1.5),
      cyl(0.27, 0.27, 1.3, 9, L, -3.05, 1.45, 0.75, [Math.PI / 2, 0, 0]), cyl(0.27, 0.27, 1.3, 9, L, -3.05, 1.45, -0.75, [Math.PI / 2, 0, 0]), ...lamps(2.62, 1.2, 0.95)]),
    turret: merge([part(new THREE.SphereGeometry(1.5, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), L, [-0.1, 1.45, 0], [0, 0, 0], [1.12, 0.72, 0.98]), box(0.5, 0.42, 0.7, D, 1.35, 1.8, 0), cyl(0.38, 0.42, 0.26, 9, G, -0.4, 2.5, 0.45), cyl(0.34, 0.36, 0.2, 9, D, -0.3, 2.48, -0.45),
      cyl(0.22, 0.22, 0.2, 9, '#2a3038', 1, 2.42, 0.62, [0, 0, -Math.PI / 2]), box(0.12, 0.3, 0.3, D, 0.9, 2.25, 0.62), box(0.9, 0.1, 0.1, '#2a2e27', 0.1, 2.75, -0.45), cyl(0.02, 0.03, 1.9, 4, '#22261d', -1.1, 3, -0.5)]),
    barrel: merge([gun(0.15, 1.4, 4.6, 1.85, D), cyl(0.21, 0.21, 0.55, 9, G, 4.35, 1.85, 0, [0, 0, -Math.PI / 2])]), num: [-0.5, 1.95, 1.36, 1.6],
  };
}
/** Т-90: низкая гранёная башня с блоками динамической защиты, красные прожекторы, бортовые экраны, пулемёт. */
function t90(): TankModel {
  const G = '#59683f', L = '#6b7a4d', D = '#3f4a30', S = '#9a8d62', xs = [-2.3, -1.4, -0.5, 0.4, 1.3, 2.2];
  return {
    hull: merge([track(1.3, 1), track(-1.3, 1), ...wheels(xs, 0.38, 1.3), ...wheels(xs, 0.38, -1.3), slab([[-3.05, 0.7], [-2.95, 1.35], [1.5, 1.35], [3.2, 0.85], [2.7, 0.5], [-2.8, 0.5]], 2.1, G),
      box(6, 0.1, 3.7, L, -0.05, 1.12, 0), ...[1.82, -1.82].flatMap((z) => [box(5.6, 0.42, 0.07, D, -0.1, 0.92, z), ...[0.6, 1.4, 2.2].map((x) => box(0.72, 0.5, 0.12, x === 1.4 ? S : G, x, 0.95, z))]),
      ...[-0.8, 0, 0.8].flatMap((z) => [box(0.62, 0.14, 0.7, z ? G : S, 2.1, 1.25, z, [0, 0, -0.3])]), box(1.7, 0.12, 1.7, D, -2, 1.42, 0), ...[-2.5, -2.1, -1.7].map((x) => box(0.16, 0.08, 1.5, '#2e3725', x, 1.5, 0)),
      cyl(0.26, 0.26, 1.35, 9, S, -3.2, 1.35, 0.8, [Math.PI / 2, 0, 0]), cyl(0.26, 0.26, 1.35, 9, G, -3.2, 1.35, -0.8, [Math.PI / 2, 0, 0]), ...lamps(2.85, 1.15, 0.95)]),
    turret: merge([slab([[1.5, 0.42], [0.9, 1.18], [-0.9, 1.35], [-1.75, 0.75], [-1.7, -0.75], [-0.9, -1.35], [0.9, -1.18], [1.5, -0.42]], 0.68, G).rotateX(-Math.PI / 2).translate(0, 1.76, 0),
      ...[1, -1].flatMap((q) => [box(1.15, 0.52, 0.55, S, 1.2, 1.82, q * 0.86, [0, q * 0.5, -0.12]), box(0.9, 0.5, 0.4, L, 0.25, 1.82, q * 1.25, [0, q * 0.12, 0]), box(0.3, 0.32, 0.32, '#2a2320', 1.62, 2.1, q * 0.5), box(0.05, 0.24, 0.24, '#ff3a22', 1.79, 2.1, q * 0.5)]),
      box(0.75, 0.5, 2, D, -1.95, 1.78, 0), cyl(0.4, 0.42, 0.25, 9, L, -0.4, 2.2, 0.5), cyl(0.36, 0.38, 0.18, 9, D, -0.35, 2.17, -0.5), box(1.15, 0.1, 0.1, '#23271f', 0.1, 2.55, 0.5), box(0.4, 0.2, 0.2, '#23271f', -0.5, 2.5, 0.5),
      ...[0, 1, 2, 3].flatMap((k) => [1, -1].map((q) => cyl(0.07, 0.07, 0.34, 6, '#23271f', -0.5 - k * 0.24, 2.05, q * 1.42, [q * 0.9, 0, 0]))), cyl(0.015, 0.03, 2.3, 4, '#22261d', -1.8, 3.1, 0.8), cyl(0.015, 0.03, 2.3, 4, '#22261d', -1.8, 3.1, -0.8)]),
    barrel: merge([gun(0.17, 1.4, 5, 1.85, D), cyl(0.24, 0.24, 0.75, 10, G, 3.2, 1.85, 0, [0, 0, -Math.PI / 2]), cyl(0.2, 0.2, 0.12, 10, S, 2.3, 1.85, 0, [0, 0, -Math.PI / 2]), box(0.4, 0.36, 0.5, D, 1.5, 1.85, 0)]), num: [-1.95, 1.8, 1.03, 2.35],
  };
}
const MODELS = { t34, t55, t90 };

/** Главный доставщик: курьер в шлеме на электромопеде, за спиной короб. Марка вымышленная. */
function mopedGeo(rider: boolean) {
  const V = SKIN.boss.body, A = SKIN.boss.lid, K = '#22262d', g: THREE.BufferGeometry[] = [];
  for (const x of [-0.78, 0.82]) g.push(cyl(0.36, 0.36, 0.16, 12, K, x, 0.36, 0, [Math.PI / 2, 0, 0]), cyl(0.17, 0.17, 0.18, 8, '#c8ced6', x, 0.36, 0, [Math.PI / 2, 0, 0]));
  g.push(box(1.05, 0.14, 0.42, V, 0.05, 0.42, 0), box(0.62, 0.42, 0.4, A, -0.42, 0.68, 0), box(0.78, 0.14, 0.4, K, -0.42, 0.95, 0), box(0.12, 0.85, 0.38, V, 0.62, 0.8, 0, [0, 0, 0.28]), cyl(0.035, 0.035, 0.9, 5, '#c8ced6', 0.62, 0.95, 0, [0, 0, 0.28]),
    box(0.08, 0.07, 0.85, K, 0.48, 1.36, 0), cyl(0.12, 0.12, 0.1, 8, '#fff6d2', 0.72, 1.18, 0, [0, 0, -Math.PI / 2]), box(0.06, 0.12, 0.26, '#e5383b', -0.86, 0.85, 0), box(0.5, 0.08, 0.2, V, 0.82, 0.76, 0));
  if (rider) g.push(...[0.16, -0.16].flatMap((z) => [box(0.62, 0.18, 0.18, '#2c3a55', -0.05, 1.05, z), box(0.17, 0.58, 0.17, '#2c3a55', 0.22, 0.76, z), box(0.3, 0.12, 0.17, '#f1efe9', 0.28, 0.5, z), box(0.66, 0.15, 0.15, V, 0.2, 1.5, z * 1.9, [0, 0, -0.32])]),
    box(0.38, 0.72, 0.5, V, -0.22, 1.42, 0, [0, 0, -0.12]), box(0.4, 0.1, 0.52, A, -0.2, 1.42, 0, [0, 0, -0.12]), box(0.2, 0.2, 0.2, '#d9a37c', -0.12, 1.84, 0), part(new THREE.SphereGeometry(0.27, 10, 7), A, [-0.12, 2.02, 0]), box(0.1, 0.16, 0.36, '#1b232c', 0.12, 2, 0),
    box(0.72, 0.78, 0.78, A, -0.82, 1.55, 0), box(0.74, 0.14, 0.8, V, -0.82, 1.55, 0), box(0.74, 0.08, 0.8, K, -0.82, 1.95, 0), cyl(0.02, 0.02, 1.1, 4, K, -1.1, 2.4, 0.3), part(new THREE.ConeGeometry(0.22, 0.6, 3), SKIN.boss.flag, [-1.38, 2.8, 0.3], [0, 0, Math.PI / 2], [1, 1, 0.16]));
  return merge(g);
}
/** Курьер без мопеда: бежит с поднятыми руками, в руке белый платок. */
function runnerGeo() {
  const V = SKIN.boss.body, A = SKIN.boss.lid;
  return merge([box(0.18, 0.75, 0.18, '#2c3a55', 0.14, 0.42, 0.14, [0, 0, 0.35]), box(0.18, 0.75, 0.18, '#2c3a55', -0.14, 0.42, -0.14, [0, 0, -0.35]), box(0.36, 0.7, 0.52, V, 0, 1.12, 0), box(0.38, 0.1, 0.54, A, 0, 1.12, 0),
    box(0.14, 0.7, 0.14, V, 0, 1.75, 0.36, [0.25, 0, 0]), box(0.14, 0.7, 0.14, V, 0, 1.75, -0.36, [-0.25, 0, 0]), box(0.2, 0.18, 0.2, '#d9a37c', 0, 1.56, 0), part(new THREE.SphereGeometry(0.26, 10, 7), A, [0, 1.76, 0]), box(0.08, 0.15, 0.34, '#1b232c', 0.23, 1.74, 0), box(0.05, 0.34, 0.46, '#ffffff', 0, 2.26, 0.62)]);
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
  private hull: THREE.Group; private turret = new THREE.Group(); private barrel = new THREE.Group();
  private models = new Map<TankKind, THREE.Object3D[]>(); private solid: THREE.Material;
  private runner: THREE.Mesh; private wreck: THREE.Mesh; private marks: Pool;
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
    const g = this.group; this.solid = solid;
    this.hull = new THREE.Group(); this.hull.rotation.order = 'YZX'; this.turret.add(this.barrel);
    const mk = (geo: THREE.BufferGeometry) => { const m = new THREE.Mesh(geo, solid); m.castShadow = true; m.visible = false; g.add(m); return m; };
    this.runner = mk(runnerGeo()); this.wreck = mk(mopedGeo(false));
    for (const z of [-0.6, 0.6]) { const j = new THREE.Mesh(new THREE.ConeGeometry(0.3, 1.6, 6).rotateZ(Math.PI / 2).translate(-0.8, 0, 0), new THREE.MeshBasicMaterial({ color: '#ff9f1c' })); j.position.set(-2.9, 0.95, z); this.hull.add(j); this.jets.push(j); }
    g.add(this.hull, this.turret);

    this.robots = { normal: new Pool(g, robotGeo('normal'), solid, 48, true), fast: new Pool(g, robotGeo('fast'), solid, 48, true), armor: new Pool(g, robotGeo('armor'), solid, 48, true), boss: new Pool(g, mopedGeo(true), solid, 2, true) };
    const soft = (color: string, opacity: number, add = false) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending });
    const cone = new THREE.BufferGeometry(); cone.setAttribute('position', new THREE.Float32BufferAttribute([0.9, 0, -0.35, 4.8, 0, -1.6, 4.8, 0, 1.6, 0.9, 0, -0.35, 4.8, 0, 1.6, 0.9, 0, 0.35], 3));
    this.tracks = new Pool(g, new THREE.PlaneGeometry(0.42, 0.8).rotateX(-Math.PI / 2), soft('#2b2823', 0.26), 380); this.tracks.mesh.renderOrder = -4;
    this.scorch = new Pool(g, new THREE.CircleGeometry(1, 9).rotateX(-Math.PI / 2), soft('#221d1a', 0.45), 64); this.scorch.mesh.renderOrder = -4;
    this.beams = new Pool(g, cone, soft('#fff0aa', 0.22), 60); this.beams.mesh.renderOrder = -3;
    this.rings = new Pool(g, new THREE.RingGeometry(0.82, 1, 24).rotateX(-Math.PI / 2), soft('#fff6d6', 0.75), 8);
    this.marks = new Pool(g, new THREE.RingGeometry(0.78, 1, 24).rotateX(-Math.PI / 2), soft('#ffffff', 0.85), 12); this.marks.mesh.renderOrder = -3;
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

  /** Модель выбранного танка собирается при первом выборе и дальше только включается. */
  private pick(kind: TankKind) {
    let own = this.models.get(kind);
    if (!own) {
      const { hull, turret, barrel, num } = MODELS[kind](), cv = document.createElement('canvas'); cv.width = 128; cv.height = 64; const c = cv.getContext('2d')!;
      const mk = (geo: THREE.BufferGeometry, to: THREE.Group) => { const m = new THREE.Mesh(geo, this.solid); m.castShadow = m.receiveShadow = true; to.add(m); return m; };
      own = [mk(hull, this.hull), mk(turret, this.turret), mk(barrel, this.barrel)];
      c.fillStyle = '#f4f1e8'; c.font = '700 60px "Arial Narrow", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(TANKS[kind].number, 64, 35);
      const paint = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false });
      const sign = (w: number, h: number, x: number, y: number, z: number, ry: number) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), paint); m.position.set(x, y, z); m.rotation.y = ry; this.turret.add(m); own!.push(m); };
      for (const q of [1, -1]) sign(1, 0.5, num[0], num[1], num[2] * q, q > 0 ? 0 : Math.PI);
      sign(1.2, 0.5, -num[3], num[1], 0, -Math.PI / 2);
      this.models.set(kind, own);
    }
    for (const [k, l] of this.models) for (const m of l) m.visible = k === kind;
  }

  update(g: Game, fx: Fx, dt: number) {
    this.t += dt;
    const T = g.tank, t = this.t;
    this.pick(g.kind);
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
      const k = r.kind === 'boss' ? 1.5 : r.kind === 'armor' ? 1.45 : r.kind === 'fast' ? 1.12 : 1.25, hurt = r.kind === 'armor' ? 0.5 + r.hp / 6 : 1;
      const col = r.flash > 0.3 ? new THREE.Color(3, 3, 3) : new THREE.Color(hurt, hurt, hurt);
      this.robots[r.kind].add(r.x, Math.abs(Math.sin(t * 14 + r.id)) * Math.min(0.08, r.v * 0.015), r.z, 0, -r.a, Math.sin(t * 11 + r.id) * 0.02 * Math.min(3, r.v), k, k, k, col);
      this.beams.add(r.x, 0.05, r.z, 0, -r.a, 0, k, 1, k);
    }
    for (const p of Object.values(this.robots)) p.end();
    this.beams.end();

    // круг под главным доставщиком и места, куда падают коробки
    this.marks.begin();
    const boss = g.boss; if (boss) { const s = 2.6 + Math.sin(t * 6) * 0.2; this.marks.add(boss.x, 0.06, boss.z, 0, 0, 0, s, 1, s, '#ff3b30'); }
    for (const p of g.parcels) { const s = 3.3 - p.t * 1.6; this.marks.add(p.tx, 0.07, p.tz, 0, 0, 0, s, 1, s, '#ffb52e'); }
    this.marks.end();
    this.runner.visible = !!g.runner; this.wreck.visible = !!g.wreck;
    if (g.runner) { this.runner.position.set(g.runner.x, Math.abs(Math.sin(t * 13)) * 0.22, g.runner.z); this.runner.rotation.set(0, -g.runner.a, 0); this.runner.scale.set(1.5, 1.5, Math.sin(t * 13) > 0 ? 1.5 : -1.5); }
    if (g.wreck) { this.wreck.position.set(g.wreck.x, 0.35, g.wreck.z); this.wreck.rotation.set(Math.PI / 2 - 0.1, 0, g.wreck.a); this.wreck.scale.setScalar(1.5); }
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
    this.bits(fx, g);
  }

  private bits(fx: Fx, g: Game) {
    const { smoke, glow, cubes, discs, bags } = this, all = [smoke, glow, cubes, discs, bags];
    for (const p of all) p.begin();
    for (const p of g.parcels) { const y = 2.2 + Math.sin(p.t * Math.PI) * 7 - p.t * 1.6, r = p.t * 9 + p.id; cubes.add(p.x, y, p.z, r, r, 0, 1.7, 0.4, 1.7, '#f2ede2'); cubes.add(p.x, y, p.z, r, r, 0, 1.1, 0.43, 1.1, '#e2452f'); }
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
