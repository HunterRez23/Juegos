import { PhysicsSoundEvent } from './types';

/**
 * Procedural Web Audio billiard acoustics synthesizer:
 * Crisp phenolic ball-to-ball resin clacks, leather cue tip thumps,
 * damped rubber rail thuds, and hollow pocket cup drops.
 */
class BilliardAudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private noiseBuffer: AudioBuffer | null = null;
  private lastBallClickMs = 0;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    if (!this.noiseBuffer) {
      const len = Math.floor(this.ctx.sampleRate * 0.25);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
      this.noiseBuffer = buf;
    }
    return this.ctx;
  }

  public playEvents(events: PhysicsSoundEvent[]): void {
    for (const ev of events) {
      if (ev.type === 'cue') this.playCueStrike(ev.intensity);
      else if (ev.type === 'ball') this.playBallClick(ev.intensity);
      else if (ev.type === 'rail') this.playRailThud(ev.intensity);
      else if (ev.type === 'pocket') this.playPocketDrop();
    }
  }

  public playCueStrike(intensity: number): void {
    const ctx = this.getContext();
    if (!ctx || intensity <= 0.01) return;
    const now = ctx.currentTime;
    const vol = 0.08 + intensity * 0.22;

    // Low wooden cue thump
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(175 + intensity * 90, now);
    osc.frequency.exponentialRampToValueAtTime(58, now + 0.065);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);

    // Crisp leather tip / chalk transient
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2200, now);
      filter.Q.setValueAtTime(2.5, now);
      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(vol * 0.65, now);
      nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.025);
      src.connect(filter);
      filter.connect(nGain);
      nGain.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.03);
    }
  }

  public playBallClick(intensity: number): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const nowMs = performance.now();
    if (nowMs - this.lastBallClickMs < 14) return;
    this.lastBallClickMs = nowMs;

    const now = ctx.currentTime;
    const vol = Math.min(0.28, 0.035 + intensity * 0.24);

    // Dual phenolic resin resonant frequencies (~2650Hz & ~5300Hz)
    const freqs = [2620 + Math.random() * 140, 5240 + Math.random() * 240];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now);
      gain.gain.setValueAtTime(vol * (idx === 0 ? 0.65 : 0.35), now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + (idx === 0 ? 0.032 : 0.018));
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.036);
    });

    // Ultra-short broadband crack transient
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(1800, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(vol * 0.7, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.011);
      src.connect(hp);
      hp.connect(ng);
      ng.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.014);
    }
  }

  public playRailThud(intensity: number): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = Math.min(0.2, 0.03 + intensity * 0.16);

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.07);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  public playPocketDrop(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Two-stage hollow pocket drop + wooden return track clack
    const hits = [
      { delay: 0, freq: 190, vol: 0.14 },
      { delay: 0.075, freq: 135, vol: 0.11 },
      { delay: 0.16, freq: 112, vol: 0.07 },
    ];
    for (const h of hits) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(h.freq, now + h.delay);
      osc.frequency.exponentialRampToValueAtTime(62, now + h.delay + 0.06);
      gain.gain.setValueAtTime(0.0001, now + h.delay);
      gain.gain.linearRampToValueAtTime(h.vol, now + h.delay + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + h.delay + 0.075);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + h.delay);
      osc.stop(now + h.delay + 0.08);
    }
  }
}

export const billiardAudio = new BilliardAudioEngine();
