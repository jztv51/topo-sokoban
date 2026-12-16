/**
 * 轻量 WebAudio 音效引擎（全部为代码合成，无外部素材，不受版权限制）。
 * 只在用户操作后惰性创建 AudioContext；不发起任何网络请求。
 */
type Wave = OscillatorType;

interface ToneOptions {
  freq: number;
  duration: number;
  type?: Wave;
  gain?: number;
  when?: number;
  slideTo?: number;
}

class SfxEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.6;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) this.suspend();
  }

  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, volume));
  }

  private getContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    try {
      if (!this.ctx) this.ctx = new Ctor();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return this.ctx;
    } catch {
      return null;
    }
  }

  private suspend(): void {
    if (this.ctx && this.ctx.state === 'running') void this.ctx.suspend();
  }

  private tone(ctx: AudioContext, opts: ToneOptions): void {
    const { freq, duration, type = 'square', gain = 0.12, when = 0, slideTo } = opts;
    const start = ctx.currentTime + when;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (slideTo !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), start + duration);
    }
    const peak = Math.max(0.0001, gain * this.volume);
    amp.gain.setValueAtTime(0.0001, start);
    amp.gain.exponentialRampToValueAtTime(peak, start + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(amp).connect(ctx.destination);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  private play(build: (ctx: AudioContext) => void): void {
    if (!this.enabled || this.volume <= 0) return;
    const ctx = this.getContext();
    if (!ctx) return;
    try {
      build(ctx);
    } catch {
      // 音效失败绝不影响游戏逻辑。
    }
  }

  move(): void {
    this.play((ctx) => this.tone(ctx, { freq: 360, duration: 0.06, gain: 0.075, slideTo: 440 }));
  }

  push(): void {
    this.play((ctx) => {
      this.tone(ctx, { freq: 170, duration: 0.09, gain: 0.11, slideTo: 120 });
      this.tone(ctx, { freq: 340, duration: 0.045, gain: 0.04, when: 0.02, type: 'triangle' });
    });
  }

  blocked(): void {
    this.play((ctx) => this.tone(ctx, { freq: 110, duration: 0.11, gain: 0.085, type: 'sawtooth', slideTo: 80 }));
  }

  goal(): void {
    this.play((ctx) => {
      this.tone(ctx, { freq: 660, duration: 0.09, gain: 0.085, type: 'square' });
      this.tone(ctx, { freq: 880, duration: 0.13, gain: 0.075, when: 0.08, type: 'square' });
    });
  }

  undo(): void {
    this.play((ctx) => this.tone(ctx, { freq: 300, duration: 0.07, gain: 0.06, type: 'triangle', slideTo: 210 }));
  }

  win(): void {
    this.play((ctx) => {
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        this.tone(ctx, { freq, duration: i === 3 ? 0.32 : 0.14, gain: 0.085, when: i * 0.11, type: 'square' });
      });
      this.tone(ctx, { freq: 261.63, duration: 0.38, gain: 0.04, when: 0.05, type: 'triangle' });
    });
  }
}

export const sfx = new SfxEngine();
