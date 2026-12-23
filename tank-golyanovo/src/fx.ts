import type { GameEvent, RobotKind } from './sim/game';

export type BitKind = 'smoke' | 'fire' | 'spark' | 'box' | 'pizza' | 'slice' | 'bag' | 'wheel' | 'plate' | 'leaf' | 'plank';
export interface Bit { k: BitKind; x: number; z: number; h: number; vx: number; vz: number; vh: number; t: number; max: number; s: number; c: string; r: number; vr: number }
export interface Pop { x: number; z: number; t: number; text: string; color: string; big: boolean }

export const SKIN: Record<RobotKind, { body: string; lid: string; flag: string }> = {
  normal: { body: '#f4f1e8', lid: '#2f8f8a', flag: '#ff7a1a' },
  fast: { body: '#ffc42e', lid: '#d9480f', flag: '#e0218a' },
  armor: { body: '#7d8794', lid: '#4b5563', flag: '#d61f2c' },
  boss: { body: '#6a3fc0', lid: '#8fe04a', flag: '#ff2f2f' },
};
const CARS = ['#e9ebee', '#1f2329', '#8d949d', '#b3262b', '#2b4d86', '#e9ebee', '#4d5560', '#c9b896', '#2f6b52'];
export const carColor = (id: number) => CARS[(id * 7) % CARS.length];
const pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)];
const R = (a: number, b: number) => a + Math.random() * (b - a);

/** Частицы, следы и всплывающие очки. Только картинка, на правила не влияет. */
export class Fx {
  bits: Bit[] = [];
  pops: Pop[] = [];
  scorch: { x: number; z: number; r: number }[] = [];
  rings: { x: number; z: number; t: number; r: number }[] = [];
  flash: { x: number; z: number; a: number; t: number } | null = null;
  fallen = new Map<number, number>();
  shake = 0;
  limit = 420;

  private add(k: BitKind, x: number, z: number, a: number, v: number, up: number, max: number, s: number, c: string, h = 0.6) {
    if (this.bits.length >= this.limit) this.bits.shift();
    this.bits.push({ k, x, z, h, vx: Math.cos(a) * v, vz: Math.sin(a) * v, vh: up, t: 0, max, s, c, r: R(0, 6), vr: R(-9, 9) });
  }

  on(e: GameEvent) {
    switch (e.t) {
      case 'shoot':
        this.flash = { x: e.x, z: e.z, a: e.a, t: 0 };
        this.shake = Math.max(this.shake, 0.35);
        for (let i = 0; i < 9; i++) this.add('smoke', e.x, e.z, e.a + R(-0.5, 0.5), R(3, 12), R(0, 1.5), R(0.5, 1.1), R(0.5, 1), pick(['#e8e4da', '#cfcabf', '#b9b4aa']), 2);
        break;
      case 'explode':
        this.shake = Math.max(this.shake, 0.5);
        this.scorch.push({ x: e.x, z: e.z, r: R(1.6, 2.3) });
        if (this.scorch.length > 60) this.scorch.shift();
        this.rings.push({ x: e.x, z: e.z, t: 0, r: 4.4 });
        for (let i = 0; i < 12; i++) this.add('fire', e.x, e.z, R(0, 6.3), R(1, 8), R(1, 5), R(0.22, 0.5), R(0.7, 1.6), pick(['#fff3b0', '#ffd23f', '#ff9f1c', '#f3541d']));
        for (let i = 0; i < 9; i++) this.add('smoke', e.x, e.z, R(0, 6.3), R(0.6, 4), R(1.5, 4), R(0.8, 1.7), R(0.9, 1.7), pick(['#5a5654', '#777270', '#99938e']));
        for (let i = 0; i < 9; i++) this.add('spark', e.x, e.z, R(0, 6.3), R(9, 20), R(2, 7), R(0.25, 0.5), 0.14, '#ffe08a');
        break;
      case 'kill': {
        const s = SKIN[e.kind];
        const fly = () => e.a + R(-1.3, 1.3);
        if (e.crush) {
          this.shake = Math.max(this.shake, 0.3);
          this.scorch.push({ x: e.x, z: e.z, r: 0.9 });
          for (let i = 0; i < 10; i++) this.add('spark', e.x, e.z, R(0, 6.3), R(5, 13), R(1, 5), R(0.2, 0.45), 0.14, '#ffe08a');
          for (let i = 0; i < 4; i++) this.add('smoke', e.x, e.z, R(0, 6.3), R(1, 3), R(0.5, 1.5), R(0.5, 1), R(0.6, 1), '#a9a49b');
        }
        for (let i = 0; i < 6; i++) this.add('wheel', e.x, e.z, R(0, 6.3), R(4, 10), R(4, 9), R(4, 6), 0.34, '#2a2d33');
        for (let i = 0; i < 7; i++) this.add('plate', e.x, e.z, fly(), R(3, 11), R(4, 9), R(4, 6), R(0.35, 0.7), pick([s.body, s.body, s.lid]));
        // посылки
        const cargo = e.kind === 'boss' ? 16 : e.kind === 'armor' ? 6 : 3;
        for (let i = 0; i < cargo; i++) {
          const k = pick<BitKind>(['pizza', 'box', 'bag', 'box']);
          const col = k === 'pizza' ? '#f2ede2' : k === 'box' ? pick(['#c8955a', '#b98548', '#d6a86c']) : pick(['#e8d9b8', '#7fc8a9', '#e58f8f']);
          this.add(k, e.x, e.z, fly(), R(3, 8), R(6, 11), R(7, 10), k === 'pizza' ? 1 : R(0.6, 0.85), col);
          if (k === 'pizza') for (let j = 0; j < 3; j++) this.add('slice', e.x, e.z, fly(), R(3, 8), R(5, 9), R(6, 9), 0.5, '#f2b33d');
        }
        this.pop(e.x, e.z, `+${e.points}`, e.mult > 1 ? '#ffd23f' : '#ffffff', e.points >= 50);
        break;
      }
      case 'dent':
        for (let i = 0; i < 10; i++) this.add('spark', e.x, e.z, e.a + R(-1.2, 1.2), R(6, 16), R(2, 6), R(0.3, 0.6), 0.16, '#fff1c0');
        if (e.kind === 'boss') {
          this.add('box', e.x, e.z, e.a + R(-1, 1), R(3, 7), R(5, 9), R(5, 7), 0.7, '#c8955a');
          this.pop(e.x, e.z, pick(['попал!', 'есть!', 'ещё!']), '#ffd23f', false);
        } else { this.add('plate', e.x, e.z, e.a, 6, 6, 4, 0.5, SKIN.armor.body); this.pop(e.x, e.z, 'броня!', '#cfd6df', false); }
        break;
      case 'splat':
        for (let i = 0; i < 5; i++) this.add('slice', e.x, e.z, R(0, 6.3), R(2, 6), R(2, 6), R(3, 5), 0.55, '#f2b33d');
        for (let i = 0; i < 9; i++) this.add('leaf', e.x, e.z, R(0, 6.3), R(2, 7), R(1, 4), R(0.5, 1), R(0.25, 0.5), pick(['#c4332a', '#ffd25a']));
        this.add('pizza', e.x, e.z, 0, 0, 2, 4, 1, '#f2ede2');
        if (e.hit) { this.shake = Math.max(this.shake, 0.6); this.pop(e.x, e.z, '−20, прилипла пицца', '#ff9a8a', true); }
        break;
      case 'break': {
        const { p } = e;
        this.fallen.set(p.id, e.a);
        if (p.kind === 'tree') for (let i = 0; i < 10; i++) this.add('leaf', p.x + Math.cos(e.a) * 2, p.z + Math.sin(e.a) * 2, R(0, 6.3), R(1, 5), R(1, 5), R(0.8, 1.8), R(0.25, 0.5), pick(['#6f9a4c', '#88ad5c', '#54803c']));
        else if (p.kind === 'car') {
          this.shake = Math.max(this.shake, 0.4);
          for (let i = 0; i < 9; i++) this.add('plate', p.x, p.z, R(0, 6.3), R(3, 8), R(3, 7), R(3, 5), R(0.25, 0.5), pick(['#cfe3ee', '#cfe3ee', carColor(p.id)]));
          for (let i = 0; i < 3; i++) this.add('wheel', p.x, p.z, R(0, 6.3), R(3, 7), R(3, 6), R(3, 5), 0.34, '#2a2d33');
          for (let i = 0; i < 5; i++) this.add('smoke', p.x, p.z, R(0, 6.3), R(1, 3), R(1, 2.5), R(0.8, 1.6), R(0.8, 1.4), '#8d8a86');
        } else for (let i = 0; i < 4; i++) this.add('plank', p.x, p.z, e.a + R(-0.8, 0.8), R(3, 8), R(2, 6), R(2, 4), R(0.5, 0.9), p.kind === 'fence' ? pick(['#d9b23c', '#4d8f5b']) : p.kind === 'lamp' || p.kind === 'stop' ? '#6b7280' : '#a8703a');
        break;
      }
      case 'bonus':
        this.rings.push({ x: e.x, z: e.z, t: 0, r: 6 });
        this.pop(e.x, e.z, { rapid: 'Быстрая перезарядка', boost: 'Ускорение', time: '+15 секунд' }[e.kind], '#9ff0c0', true);
        break;
      case 'bump': this.shake = Math.max(this.shake, 0.3); break;
    }
  }
  private pop(x: number, z: number, text: string, color: string, big: boolean) { this.pops.push({ x, z, text, color, big, t: 0 }); }

  step(dt: number) {
    this.shake = Math.max(0, this.shake - dt * 1.8);
    if (this.flash && (this.flash.t += dt) > 0.09) this.flash = null;
    for (const b of this.bits) {
      b.t += dt;
      const soft = b.k === 'smoke' || b.k === 'fire' || b.k === 'leaf';
      const drag = Math.exp(-dt * (soft ? 2.6 : b.h <= 0 ? 7 : 0.6));
      b.vx *= drag; b.vz *= drag; b.x += b.vx * dt; b.z += b.vz * dt; b.r += b.vr * dt;
      if (soft) { b.h += b.vh * dt; b.vh *= drag; }
      else {
        b.vh -= 22 * dt; b.h += b.vh * dt;
        if (b.h < 0) { b.h = 0; b.vh = b.vh < -3 ? -b.vh * 0.35 : 0; b.vr *= 0.4; }
      }
    }
    this.bits = this.bits.filter((b) => b.t < b.max);
    for (const r of this.rings) r.t += dt;
    this.rings = this.rings.filter((r) => r.t < 0.4);
    for (const p of this.pops) p.t += dt;
    this.pops = this.pops.filter((p) => p.t < 1.1);
  }
}
