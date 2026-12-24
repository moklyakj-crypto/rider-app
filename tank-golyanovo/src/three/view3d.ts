import * as THREE from 'three';
import { type Fx, SKIN } from '../fx';
import { FLOOR, Ground } from '../ground';
import { screen } from '../screen';
import type { Game, GameEvent } from '../sim/game';
import { inPoly, wrap } from '../sim/geom';
import type { World } from '../sim/world';
import { Actors } from './actors';
import { City } from './city';

const SKY = '#cfe0ea';

/** Трёхмерный вид: камера сзади сверху. Правила игры о нём ничего не знают. */
export class View3D {
  quality = 0;
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** куда смотрит камера; джойстики считают направления от неё */
  yaw = 0;
  readonly renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(52, 1, 0.5, 700);
  private sun = new THREE.DirectionalLight('#fff0d2', 3.1);
  private city: City; private actors = new Actors();
  private over: CanvasRenderingContext2D;
  private back = 16; private up = 11; private W = 0; private H = 0; private dpr = 1; private t = 0;
  private look = new THREE.Vector3(); private v = new THREE.Vector3(); private ray = new THREE.Raycaster();

  constructor(canvas: HTMLCanvasElement, private overlay: HTMLCanvasElement, private world: World, private phone: boolean) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.over = overlay.getContext('2d')!;
    this.scene.background = new THREE.Color(SKY); this.scene.fog = new THREE.Fog(SKY, 120, 330);
    this.scene.add(new THREE.HemisphereLight('#e4f0fb', '#9a9270', 2.1), this.sun, this.sun.target);
    this.sun.castShadow = true;
    const s = this.sun.shadow, R = phone ? 48 : 70;
    s.mapSize.setScalar(phone ? 1024 : 2048); s.camera.left = s.camera.bottom = -R; s.camera.right = s.camera.top = R; s.camera.near = 1; s.camera.far = 260; s.bias = -0.0006; s.normalBias = 0.05;
    this.city = new City(world, new Ground(world)); this.city.tilePx = phone ? 512 : 1024;
    this.scene.add(this.city.group, this.actors.group);
    this.resize();
  }

  resize() {
    this.W = screen.W; this.H = screen.H;
    this.dpr = Math.min(devicePixelRatio || 1, this.quality > 1 ? 1 : this.quality > 0 ? 1.3 : this.phone ? 2 : 1.75);
    this.renderer.setPixelRatio(this.dpr); this.renderer.setSize(this.W, this.H, false);
    const o = Math.min(2, devicePixelRatio || 1); this.overlay.width = this.W * o; this.overlay.height = this.H * o; this.over.setTransform(o, 0, 0, o, 0, 0);
    const tall = this.W / this.H < 0.85;
    this.cam.aspect = this.W / this.H; this.cam.fov = tall ? 66 : 52; this.back = tall ? 17 : 16; this.up = tall ? 14.5 : 10.5; this.cam.updateProjectionMatrix();
    if (this.quality > 1 && this.sun.castShadow) this.sun.castShadow = false;
  }
  reset(g: Game) { this.yaw = g.tank.a; this.city.reset(); this.actors.reset(); this.place(g, 1); }
  on(e: GameEvent) { if (e.t === 'break') this.city.drop(e.p, e.a); }

  /**
   * Видно ли танк с этого расстояния. Стены односторонние: изнутри высокого дома они не закрывают обзор,
   * поэтому мешают только низкие крыши и дома, которые целиком стоят между камерой и танком.
   */
  private clear(x: number, z: number, back: number): boolean {
    const W = this.world, dx = -Math.cos(this.yaw), dz = -Math.sin(this.yaw);
    const under = (d: number) => {
      const px = x + dx * d, pz = z + dz * d, y = 1.5 + ((this.up - 1.5) * d) / back;
      return W.buildingsNear(px, pz).find((k) => W.map.buildings[k].l * FLOOR + 1 > y && inPoly(px, pz, W.map.buildings[k].p)) ?? -1;
    };
    const home = under(back);
    if (home >= 0 && W.map.buildings[home].l * FLOOR < this.up + 1.5) return false;
    let entered = false;
    for (let d = 2; d < back; d += 1) {
      const k = under(d);
      if (k >= 0 && k !== home) return false;
      if (k === home && home >= 0) entered = true; else if (entered) return false;
    }
    return true;
  }

  private place(g: Game, k: number) {
    const T = g.tank;
    // камера идёт за корпусом и немного доворачивает за башней
    this.yaw = wrap(this.yaw + wrap(T.a + Math.sin(wrap(T.turret - T.a)) * 0.38 - this.yaw) * (1 - (1 - k) ** 3));
    // подбираем самое дальнее место, откуда танк виден
    let back = this.back;
    while (back > 5 && !this.clear(T.x, T.z, back)) back -= 1;
    const up = this.up + (this.back - back) * 0.6;
    this.v.set(T.x - Math.cos(this.yaw) * back, up, T.z - Math.sin(this.yaw) * back);
    const near = Math.max(0, 8.5 - (this.back - back) * 0.45), q = 1 - (1 - k) ** 2;
    if (k === 1) this.cam.position.copy(this.v); else { this.cam.position.x = this.v.x + (this.cam.position.x - this.v.x) * (1 - q); this.cam.position.z = this.v.z + (this.cam.position.z - this.v.z) * (1 - q); this.cam.position.y += (up - this.cam.position.y) * k; }
    this.v.set(T.x + Math.cos(this.yaw) * near, 1, T.z + Math.sin(this.yaw) * near);
    if (k === 1) this.look.copy(this.v); else this.look.lerp(this.v, q);
  }

  /** Угол от танка на точку под курсором. */
  aimAt(g: Game, sx: number, sy: number): number {
    this.v.set((sx / this.W) * 2 - 1, 1 - (sy / this.H) * 2, 0.5);
    this.ray.setFromCamera(new THREE.Vector2(this.v.x, this.v.y), this.cam);
    const { origin: o, direction: d } = this.ray.ray, t = d.y < -0.03 ? Math.min(400, (o.y - 0.8) / -d.y) : 400;
    return Math.atan2(o.z + d.z * t - g.tank.z, o.x + d.x * t - g.tank.x);
  }

  render(g: Game, fx: Fx, dt: number, mouse: { x: number; y: number } | null) {
    this.t += dt;
    if (dt) this.place(g, 1 - Math.exp(-dt * 4.2));
    const T = g.tank, sh = this.calm ? 0 : fx.shake * fx.shake * 0.9;
    const px = this.cam.position.x, py = this.cam.position.y;
    this.cam.position.x += Math.sin(this.t * 71) * sh; this.cam.position.y += Math.cos(this.t * 83) * sh; this.cam.lookAt(this.look);
    // тень едет за танком шагами, чтобы края не дрожали
    const cx = Math.round((T.x + Math.cos(this.yaw) * 22) / 4) * 4, cz = Math.round((T.z + Math.sin(this.yaw) * 22) / 4) * 4;
    this.sun.target.position.set(cx, 0, cz); this.sun.position.set(cx - 62, 120, cz - 45);
    this.city.update(dt, T.x, T.z, px, this.cam.position.z, this.yaw, this.quality > 1 ? 150 : 230);
    this.actors.update(g, fx, dt);
    this.renderer.render(this.scene, this.cam);
    this.draw(g, fx, mouse);
    this.cam.position.x = px; this.cam.position.y = py;
  }

  private project(x: number, y: number, z: number): [number, number, number] {
    this.v.set(x, y, z).project(this.cam);
    return [((this.v.x + 1) / 2) * this.W, ((1 - this.v.y) / 2) * this.H, this.v.z];
  }
  /** Поверх сцены: очки, прицел с перезарядкой, стрелки на роботов. */
  private draw(g: Game, fx: Fx, mouse: { x: number; y: number } | null) {
    const c = this.over; c.clearRect(0, 0, this.W, this.H);
    c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round';
    for (const p of fx.pops) {
      const [x, y, z] = this.project(p.x, 3 + p.t * 3, p.z); if (z > 1) continue;
      c.globalAlpha = Math.min(1, (1.1 - p.t) * 3); c.font = `800 ${p.big ? 28 : 22}px "Arial Narrow", Arial, sans-serif`;
      c.strokeStyle = 'rgba(16,26,58,.85)'; c.lineWidth = 5; c.strokeText(p.text, x, y); c.fillStyle = p.color; c.fillText(p.text, x, y);
    }
    c.globalAlpha = 1;
    const load = 1 - g.tank.reload / g.reloadTime, spot = mouse ? [mouse.x, mouse.y] : load < 1 ? this.project(g.tank.x, 4.2, g.tank.z) : null;
    if (spot) {
      const [x, y] = spot, r = mouse ? 15 : 13;
      c.lineWidth = 6; c.strokeStyle = 'rgba(16,26,58,.6)'; c.beginPath(); c.arc(x, y, r, 0, 7); c.stroke();
      c.lineWidth = 3; c.strokeStyle = load < 1 ? '#ffd23f' : '#fff'; c.beginPath(); c.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * load); c.stroke();
      if (mouse) { c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, 2.4, 0, 7); c.fill(); }
    }
    const T = g.tank, list = g.robots.map((r) => ({ r, d: Math.hypot(r.x - T.x, r.z - T.z), p: this.project(r.x, 1, r.z) }));
    const seen = list.filter((o) => o.d < 70 && o.p[2] < 1 && o.p[0] > 0 && o.p[0] < this.W && o.p[1] > 0 && o.p[1] < this.H).length;
    if (seen > 2) return;
    for (const o of list.filter((o) => o.p[2] > 1 || o.p[0] < 0 || o.p[0] > this.W || o.p[1] > this.H).sort((a, b) => a.d - b.d).slice(0, 3)) {
      const a = wrap(Math.atan2(o.r.z - T.z, o.r.x - T.x) - this.yaw) - Math.PI / 2, dx = Math.cos(a), dy = Math.sin(a);
      const k = Math.min((this.W / 2 - 26) / Math.abs(dx || 1e-6), (this.H / 2 - 26) / Math.abs(dy || 1e-6));
      c.save(); c.translate(this.W / 2 + dx * k, this.H / 2 + dy * k); c.rotate(a); c.fillStyle = SKIN[o.r.kind].flag; c.strokeStyle = '#fff'; c.lineWidth = 2.5;
      c.beginPath(); c.moveTo(12, 0); c.lineTo(-7, -9); c.lineTo(-3, 0); c.lineTo(-7, 9); c.closePath(); c.stroke(); c.fill(); c.restore();
    }
  }
}
