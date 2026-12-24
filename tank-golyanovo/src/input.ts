import { corner, local } from './screen';
import type { Input } from './sim/game';

interface Stick { zone: HTMLElement; knob: HTMLElement; base: HTMLElement; id: number; x: number; y: number; a: number; m: number }

/** Клавиатура, мышь и касания сводятся к одному состоянию. */
export class Controls {
  touch = matchMedia('(pointer: coarse)').matches;
  mouse: { x: number; y: number } | null = null;
  private keys = new Set<string>();
  private mouseDown = false;
  private fingers = new Set<number>();
  private tapped = false;
  private left: Stick; private right: Stick;
  onKey: (code: string) => void = () => {};
  onMode: () => void = () => {};

  constructor(canvas: HTMLElement, fire: HTMLElement) {
    this.left = this.stick('stick-l'); this.right = this.stick('stick-r');
    addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const onButton = (e.target as HTMLElement).closest?.('button');
      if (/^(Arrow|Space)/.test(e.code) && !onButton) e.preventDefault();
      if (!e.repeat) this.onKey(e.code);
      if (e.code === 'Space') { if (!e.repeat && !onButton) this.tapped = true; }
      this.keys.add(e.code);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { this.setTouch(false); this.mouse = local(e.clientX, e.clientY); } });
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse') { if (e.button === 0) { this.mouse = local(e.clientX, e.clientY); this.mouseDown = this.tapped = true; } } else this.setTouch(true);
    });
    addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') this.mouseDown = false; });
    addEventListener('contextmenu', (e) => e.preventDefault());
    fire.addEventListener('pointerdown', (e) => { e.preventDefault(); this.fingers.add(e.pointerId); this.tapped = true; fire.classList.add('on'); fire.setPointerCapture(e.pointerId); });
    const up = (e: PointerEvent) => { this.fingers.delete(e.pointerId); if (!this.fingers.size) fire.classList.remove('on'); };
    fire.addEventListener('pointerup', up); fire.addEventListener('pointercancel', up);
    for (const t of ['gesturestart', 'dblclick']) document.addEventListener(t, (e) => e.preventDefault());
    document.addEventListener('touchmove', (e) => { if (!(e.target as HTMLElement).closest?.('.screen')) e.preventDefault(); }, { passive: false });
  }
  setTouch(v: boolean) { if (v !== this.touch) { this.touch = v; if (v) this.mouse = null; this.onMode(); } }

  private stick(id: string): Stick {
    const zone = document.getElementById(id)!, base = zone.querySelector<HTMLElement>('.base')!, knob = zone.querySelector<HTMLElement>('.knob')!;
    const s: Stick = { zone, base, knob, id: -1, x: 0, y: 0, a: 0, m: 0 };
    const R = 48;
    const move = (e: PointerEvent) => {
      const p = local(e.clientX, e.clientY), dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy), k = Math.min(1, R / (d || 1));
      s.m = Math.min(1, d / R); if (d > 6) s.a = Math.atan2(dy, dx);
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    };
    zone.addEventListener('pointerdown', (e) => {
      if (s.id !== -1) return;
      e.preventDefault(); this.setTouch(true);
      s.id = e.pointerId; Object.assign(s, local(e.clientX, e.clientY)); zone.setPointerCapture(e.pointerId); zone.classList.add('on');
      const c = corner(zone.getBoundingClientRect());
      base.style.left = `${s.x - c.x}px`; base.style.top = `${s.y - c.y}px`; base.style.bottom = base.style.right = 'auto';
      move(e);
    });
    zone.addEventListener('pointermove', (e) => { if (e.pointerId === s.id) move(e); });
    const end = (e: PointerEvent) => { if (e.pointerId === s.id) this.release(s); };
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
    return s;
  }
  private release(s: Stick) { s.id = -1; s.m = 0; s.knob.style.transform = ''; s.base.style.cssText = ''; s.zone.classList.remove('on'); }

  clear() { this.keys.clear(); this.mouseDown = this.tapped = false; this.fingers.clear(); this.release(this.left); this.release(this.right); }

  /**
   * behind — угол камеры, если она стоит за танком (3D): тогда левый джойстик работает как газ и руль,
   * а правый отсчитывает направление от камеры. В 2D оба джойстика указывают сторону на карте.
   */
  read(aimAt: (x: number, y: number) => number, behind: number | null = null): Input {
    const k = this.keys, on = (...c: string[]) => c.some((x) => k.has(x));
    const fire = this.tapped || this.mouseDown || on('Space') || this.fingers.size > 0;
    this.tapped = false;
    const l = this.left, wheel = behind !== null && l.m > 0.15, turn = behind === null ? 0 : behind + Math.PI / 2;
    const fwd = wheel ? -Math.sin(l.a) * l.m : 0, side = wheel ? Math.cos(l.a) * l.m : 0;
    return {
      throttle: (on('KeyW', 'ArrowUp') ? 1 : 0) - (on('KeyS', 'ArrowDown') ? 1 : 0) + (Math.abs(fwd) > 0.2 ? fwd : 0),
      steer: (on('KeyD', 'ArrowRight') ? 1 : 0) - (on('KeyA', 'ArrowLeft') ? 1 : 0) + (Math.abs(side) > 0.12 ? side : 0),
      driveA: l.a, driveM: behind === null ? l.m : 0,
      aim: this.right.m > 0.2 ? this.right.a + turn : !this.touch && this.mouse ? aimAt(this.mouse.x, this.mouse.y) : null,
      assist: this.touch, fire,
    };
  }
}
