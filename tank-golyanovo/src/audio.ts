import type { GameEvent } from './sim/game';

/** Все звуки собираются из шума и генераторов, файлов нет. */
export class Sound {
  private ac: AudioContext | null = null;
  private out!: GainNode; private noise!: AudioBuffer;
  private eng: { o1: OscillatorNode; o2: OscillatorNode; f: BiquadFilterNode; g: GainNode } | null = null;
  constructor(public muted: boolean) {}

  /** Вызывать из нажатия: Safari не даёт звук без касания. */
  unlock() {
    if (!this.ac) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ac = (this.ac = new AC());
      this.out = ac.createGain(); this.out.gain.value = this.muted ? 0 : 0.8;
      const comp = ac.createDynamicsCompressor(); this.out.connect(comp); comp.connect(ac.destination);
      this.noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const g = ac.createGain(), f = ac.createBiquadFilter(), o1 = ac.createOscillator(), o2 = ac.createOscillator();
      g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 180; o1.type = 'sawtooth'; o2.type = 'square'; o1.frequency.value = 38; o2.frequency.value = 57;
      o1.connect(f); o2.connect(f); f.connect(g); g.connect(this.out); o1.start(); o2.start();
      this.eng = { o1, o2, f, g };
    }
    if (this.ac.state !== 'running') void this.ac.resume();
  }
  setMuted(m: boolean) { this.muted = m; if (this.ac) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.ac.currentTime, 0.02); }

  engine(speed: number, on: boolean) {
    if (!this.ac || !this.eng) return;
    const t = this.ac.currentTime, k = Math.min(1.5, Math.abs(speed) / 11), e = this.eng;
    e.o1.frequency.setTargetAtTime(38 + k * 34, t, 0.08); e.o2.frequency.setTargetAtTime(56 + k * 52, t, 0.08);
    e.f.frequency.setTargetAtTime(170 + k * 330, t, 0.08); e.g.gain.setTargetAtTime(on ? 0.1 + k * 0.09 : 0, t, 0.08);
  }
  private hiss(dur: number, vol: number, from: number, to: number, type: BiquadFilterType = 'lowpass', delay = 0) {
    const ac = this.ac!, t = ac.currentTime + delay, s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = this.noise; s.loop = true; f.type = type;
    f.frequency.setValueAtTime(from, t); f.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t, Math.random()); s.stop(t + dur);
  }
  private tone(type: OscillatorType, from: number, to: number, dur: number, vol: number, delay = 0) {
    const ac = this.ac!, t = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + dur);
  }
  on(e: GameEvent) {
    if (!this.ac || this.muted) return;
    switch (e.t) {
      case 'shoot': this.hiss(0.28, 0.7, 3200, 180); this.tone('sine', 170, 38, 0.3, 0.9); break;
      case 'explode': this.hiss(0.7, 0.55, 1300, 60); this.tone('sine', 95, 28, 0.5, 0.6); break;
      case 'kill':
        if (e.kind === 'boss') [523, 659, 784, 1047, 1319].forEach((f, i) => this.tone('triangle', f, f, 0.24, 0.24, 0.25 + i * 0.12));
        if (e.crush) { this.hiss(0.32, 0.6, 2400, 260, 'bandpass'); this.tone('square', 210, 55, 0.22, 0.22); }
        this.tone('square', 880 + e.mult * 90, 1500 + e.mult * 120, 0.09, 0.12); this.tone('triangle', 1300 + e.mult * 90, 1900, 0.14, 0.16, 0.08);
        for (let i = 0; i < 4; i++) this.tone('triangle', 500 + Math.random() * 1600, 260, 0.06, 0.12, 0.2 + i * 0.07 + Math.random() * 0.05); break;
      case 'dent': this.tone('square', 1500, 620, 0.2, 0.16); this.tone('triangle', 2350, 1900, 0.35, 0.16); break;
      case 'boss': [196, 196, 262, 196, 311].forEach((f, i) => { this.tone('sawtooth', f, f, 0.2, 0.13, i * 0.17); this.tone('square', f / 2, f / 2, 0.2, 0.09, i * 0.17); }); break;
      case 'throw': this.tone('sine', 420, 900, 0.18, 0.18); break;
      case 'splat': this.hiss(0.22, e.hit ? 0.7 : 0.3, 900, 160); if (e.hit) this.tone('square', 240, 90, 0.3, 0.16); break;
      case 'horn': for (const f of [392, 494]) { this.tone('sawtooth', f, f * 0.99, 0.32, 0.09); this.tone('sawtooth', f, f * 0.99, 0.4, 0.09, 0.42); } break;
      case 'break':
        if (e.p.kind === 'car') { this.hiss(0.45, 0.7, 3600, 300, 'bandpass'); this.tone('square', 160, 45, 0.3, 0.25); break; }
        this.hiss(0.16, 0.35, 2600, 700, 'bandpass'); break;
      case 'bump': this.hiss(0.18, 0.4, 420, 70); this.tone('sine', 80, 40, 0.18, 0.5); break;
      case 'bonus': [523, 659, 784, 1047].forEach((f, i) => this.tone('triangle', f, f, 0.16, 0.22, i * 0.07)); break;
      case 'wave': [330, 330, 494].forEach((f, i) => this.tone('sawtooth', f, f, 0.14, 0.09, i * 0.15)); break;
      case 'streak': this.tone('triangle', 700, 1400, 0.18, 0.2, 0.1); break;
      case 'lost': this.tone('triangle', 420, 190, 0.25, 0.15); break;
      case 'end': [784, 659, 523, 392].forEach((f, i) => this.tone('triangle', f, f, 0.3, 0.22, i * 0.17)); break;
    }
  }
  tick() { if (this.ac && !this.muted) this.tone('square', 990, 990, 0.05, 0.1); }
}
