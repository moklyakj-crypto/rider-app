import './style.css';
import mapJson from './data/map.json';
import { Sound } from './audio';
import { Fx } from './fx';
import { Controls } from './input';
import { Game, type GameEvent } from './sim/game';
import { walkLine } from './sim/geom';
import { type MapData, testMap, World } from './sim/world';
import { View3D } from './three/view3d';
import { View } from './view';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const store = {
  get: (k: string) => { try { return localStorage.getItem('tank-golyanovo.' + k); } catch { return null; } },
  set: (k: string, v: string) => { try { localStorage.setItem('tank-golyanovo.' + k, v); } catch { /* приватный режим */ } },
};
const query = new URLSearchParams(location.search);
const world = new World(query.get('map') === 'test' ? testMap() : (mapJson as unknown as MapData));
const flat = new View($<HTMLCanvasElement>('view'), world);
const controls = new Controls($('scene'), $('fire'));
let deep: View3D | null = null, is3D = store.get('view') !== '2d';
/** 3D включается, если браузер умеет WebGL; иначе остаётся вид сверху. */
function setView(want3D: boolean) {
  if (want3D && !deep) try { deep = new View3D($<HTMLCanvasElement>('view3d'), $<HTMLCanvasElement>('over'), world, controls.touch); } catch (e) { console.warn('WebGL недоступен', e); }
  is3D = want3D && !!deep;
  $('view').hidden = is3D; $('view3d').hidden = $('over').hidden = !is3D;
  $('b-view').textContent = is3D ? 'Вид сверху, 2D' : 'Вид 3D';
  document.body.classList.toggle('deep', is3D);
}
const view = () => (is3D && deep ? deep : flat);
const sound = new Sound(store.get('mute') === '1');
const hudMap = $<HTMLCanvasElement>('map');

type Mode = 'start' | 'play' | 'pause' | 'end';
let mode: Mode = 'start', game: Game, fx = new Fx();
let best = Number(store.get('best')) || 0;

/** Старт на Хабаровской, ближе к середине улицы. */
function startPoint() {
  let d = Infinity, p = { x: 0, z: 0, a: 0 };
  for (const r of world.map.roads) if (/Хабаровская|Полигон/.test(r.n ?? '')) walkLine(r.p, 4, 2, (x, z, a) => {
    const q = Math.abs(z) + Math.abs(x) * 0.3;
    if (q < d) { d = q; p = { x, z, a }; }
  });
  return p;
}
const start = startPoint();
const kids = document.querySelectorAll<HTMLElement>('#streak u');

function newGame() {
  game = new Game(world, Date.now(), start);
  fx = new Fx();
  if (controls.touch) fx.limit = 260;
  flat.reset(game); deep?.reset(game);
  lastTick = 11;
}
function setMode(m: Mode) {
  mode = m;
  for (const s of ['start', 'pause', 'end']) $('s-' + s).hidden = s !== m;
  $('hud').hidden = m === 'start';
  $('touch').hidden = m !== 'play' || !controls.touch;
  controls.clear();
  if (m !== 'play') { sound.engine(0, false); if (!controls.touch) document.querySelector<HTMLElement>(`#s-${m} .go`)?.focus({ preventScroll: true }); }
}
function play() { sound.unlock(); newGame(); setMode('play'); }
function resume() { sound.unlock(); setMode('play'); }
function finish() {
  hud(0);
  const record = game.score > best;
  if (record) { best = game.score; store.set('best', String(best)); }
  $('end-title').textContent = record ? 'Новый рекорд!' : 'Время вышло';
  $('end-score').textContent = String(game.score);
  $('end-kills').textContent = String(game.kills);
  $('end-mult').textContent = '×' + game.bestMult;
  $('end-shots').textContent = String(game.shots);
  showBest();
  setMode('end');
}
const showBest = () => document.querySelectorAll('[data-best]').forEach((e) => (e.textContent = String(best)));

const ICON = { on: '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 4V5L7 9z"/><path d="M15 9a4 4 0 0 1 0 6M17.5 6.5a8 8 0 0 1 0 11" fill="none" stroke-width="2"/></svg>', off: '<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 4V5L7 9z"/><path d="M15.5 9.5l5 5m0-5l-5 5" fill="none" stroke-width="2.2"/></svg>' };
function showMute() {
  $('b-mute').innerHTML = sound.muted ? ICON.off : ICON.on;
  $('b-mute').setAttribute('aria-label', sound.muted ? 'Включить звук' : 'Выключить звук');
  $('b-mute2').textContent = sound.muted ? 'Включить звук' : 'Выключить звук';
}
function toggleMute() { sound.setMuted(!sound.muted); store.set('mute', sound.muted ? '1' : '0'); showMute(); }

$('b-start').onclick = $('b-again').onclick = $('b-restart').onclick = play;
$('b-resume').onclick = resume;
$('b-pause').onclick = () => { if (mode === 'play') setMode('pause'); };
$('b-mute').onclick = (e) => { toggleMute(); (e.currentTarget as HTMLElement).blur(); };
$('b-mute2').onclick = toggleMute;
function toggleView() {
  const first = !deep;
  setView(!is3D); store.set('view', is3D ? '3d' : '2d'); slow = seen = 0;
  if (first) deep?.reset(game);
}
$('b-view').onclick = toggleView;
controls.onKey = (c) => {
  if (c === 'KeyM') toggleMute();
  if (c === 'KeyV') toggleView();
  if (c === 'KeyP' || c === 'Escape') { if (mode === 'play') setMode('pause'); else if (mode === 'pause') resume(); }
};
controls.onMode = () => { document.body.classList.toggle('touch', controls.touch); $('touch').hidden = mode !== 'play' || !controls.touch; };
const away = () => { if (mode === 'play') setMode('pause'); };
addEventListener('blur', away);
document.addEventListener('visibilitychange', () => { if (document.hidden) away(); });
addEventListener('resize', () => { flat.resize(); deep?.resize(); });

// ---------- табло ----------
let toastT = 0, lastTick = 11, hudT = 0, streetT = 0;
const text = (id: string, v: string) => { const e = $(id); if (e.textContent !== v) e.textContent = v; };
function toast(s: string) { text('toast', s); $('toast').classList.add('on'); toastT = 1.9; }
function onEvent(e: GameEvent) {
  fx.on(e); sound.on(e); deep?.on(e);
  if (e.t === 'wave') toast(`Волна ${e.n}: роботов больше`);
  if (e.t === 'streak') { const m = $('mult'); m.classList.remove('pop'); void m.offsetWidth; m.classList.add('pop'); }
  if (e.t === 'end') finish();
}
function hud(dt: number) {
  text('score', String(game.score)); text('mult', '×' + game.mult);
  const s = Math.ceil(game.time);
  text('time', `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
  text('wave', `волна ${game.wave + 1}`);
  $('time').parentElement!.classList.toggle('low', s <= 10);
  if (s <= 10 && s < lastTick && s > 0) sound.tick();
  lastTick = s;
  const lit = game.mult >= 5 ? 3 : game.streak % 3;
  kids.forEach((k, i) => k.classList.toggle('on', i < lit));
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('on');
  if ((hudT -= dt) <= 0) {
    hudT = 0.06;
    flat.minimap(hudMap, game);
    const box = $('effects'), on = ([['Быстрая перезарядка', game.tank.rapid], ['Ускорение', game.tank.boost]] as const).filter((x) => x[1] > 0);
    while (box.children.length > on.length) box.lastChild!.remove();
    while (box.children.length < on.length) box.append(document.createElement('div'));
    on.forEach(([n, v], i) => { const d = box.children[i] as HTMLElement; if (d.textContent !== n) d.textContent = n; d.style.setProperty('--k', String(v / 10)); });
  }
  if ((streetT -= dt) <= 0) {
    streetT = 0.5;
    const n = world.streetAt(game.tank.x, game.tank.z);
    if (n) text('street', n);
    $('street').style.opacity = n ? '1' : '0';
  }
}

// ---------- цикл ----------
let last = performance.now(), slow = 0, seen = 0;
function frame(now: number) {
  const raw = (now - last) / 1000, dt = Math.min(raw, 0.05);
  last = now;
  if (mode === 'play') {
    const input = controls.read((x, y) => view().aimAt(game, x, y), is3D && deep ? deep.yaw : null);
    const n = Math.ceil(dt / 0.02);
    for (let i = 0; i < n && !game.over; i++) game.step(dt / n, input);
    for (const e of game.events.splice(0)) onEvent(e);
    sound.engine(game.tank.v, mode === 'play');
    // если телефон не успевает, упрощаем картинку
    if (raw < 0.2) { slow += raw; if (++seen === 90) { if (slow / 90 > 0.024 && view().quality < 2) { view().quality++; view().resize(); } slow = seen = 0; } }
  }
  if (mode !== 'pause') fx.step(dt);
  view().render(game, fx, mode === 'pause' ? 0 : dt, !controls.touch && mode === 'play' ? controls.mouse : null);
  if (mode === 'play') hud(dt);
  requestAnimationFrame(frame);
}
setView(is3D); showBest(); showMute(); newGame(); setMode('start'); controls.onMode();
if (query.has('debug')) Object.assign(window, { __tank: { get game() { return game; }, get view() { return view(); }, get deep() { return deep; }, world, get fx() { return fx; } } });
requestAnimationFrame(frame);
