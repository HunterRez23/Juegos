import { PhysicsEvent } from './types';

/**
 * Zero-asset procedural Web Audio synthesizer for authentic arcade Air Hockey acoustics:
 * crisp acrylic mallet clacks, aluminum rail thumps, iron goal-post pings, goal horns, and power chimes.
 */
class AirHockeyAudio {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private lastRailTime = 0;
  private lastHitTime = 0;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  private ensureContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  public playEvents(events: PhysicsEvent[]): void {
    if (!this.enabled || events.length === 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    for (const ev of events) {
      if (ev.type === 'malletHit') {
        if (now - this.lastHitTime < 0.025) continue;
        this.lastHitTime = now;
        this.playMalletClack(ctx, now, ev.intensity);
      } else if (ev.type === 'railHit') {
        if (now - this.lastRailTime < 0.028) continue;
        this.lastRailTime = now;
        this.playRailBounce(ctx, now, ev.intensity);
      } else if (ev.type === 'postHit') {
        this.playPostPing(ctx, now, ev.intensity);
      } else if (ev.type === 'puckHit') {
        this.playMalletClack(ctx, now, ev.intensity * 0.78);
      } else if (ev.type === 'shieldBlock') {
        this.playShieldBlock(ctx, now);
      } else if (ev.type === 'powerUp') {
        this.playPowerUp(ctx, now);
      } else if (ev.type === 'goal') {
        this.playGoalHorn(ctx, now);
      }
    }
  }

  private playMalletClack(ctx: AudioContext, now: number, intensity: number): void {
    const gain = Math.max(0.06, Math.min(0.42, 0.08 + intensity * 0.34));

    // Crisp acrylic click transient
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = 540 + intensity * 380 + (Math.random() - 0.5) * 40;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(145, now + 0.055);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);

    // High resonant tap overtone
    const hi = ctx.createOscillator();
    const hiG = ctx.createGain();
    hi.type = 'sine';
    hi.frequency.setValueAtTime(1650 + intensity * 650, now);
    hi.frequency.exponentialRampToValueAtTime(720, now + 0.025);
    hiG.gain.setValueAtTime(gain * 0.45, now);
    hiG.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    hi.connect(hiG).connect(ctx.destination);
    hi.start(now);
    hi.stop(now + 0.034);
  }

  private playRailBounce(ctx: AudioContext, now: number, intensity: number): void {
    const gain = Math.max(0.04, Math.min(0.32, 0.05 + intensity * 0.26));
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(240 + intensity * 120, now);
    osc.frequency.exponentialRampToValueAtTime(88, now + 0.075);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  private playPostPing(ctx: AudioContext, now: number, intensity: number): void {
    const gain = Math.max(0.08, Math.min(0.34, 0.1 + intensity * 0.24));
    for (const freq of [1380, 2110]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now);
      g.gain.setValueAtTime(gain * 0.5, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    }
  }

  private playShieldBlock(ctx: AudioContext, now: number): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(780, now + 0.14);
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  private playPowerUp(ctx: AudioContext, now: number): void {
    const notes = [523.25, 659.25, 880];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.055;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.17);
    });
  }

  public playGoalHorn(ctxIn?: AudioContext, nowIn?: number): void {
    const ctx = ctxIn ?? this.ensureContext();
    if (!ctx) return;
    const now = nowIn ?? ctx.currentTime;

    // Rich stadium hockey horn chord
    const freqs = [155.56, 233.08, 311.13];
    for (const freq of freqs) {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(920, now);
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(0.095, now + 0.04);
      g.gain.setValueAtTime(0.09, now + 0.34);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
      osc.connect(filter).connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.64);
    }
  }

  public playCountdownTick(finalGo = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(finalGo ? 880 : 440, now);
    g.gain.setValueAtTime(finalGo ? 0.18 : 0.11, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (finalGo ? 0.22 : 0.11));
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  public playVictoryFanfare(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const t = now + idx * 0.09;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      g.gain.setValueAtTime(0.16, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.35);
    });
  }
}

export const hockeyAudio = new AirHockeyAudio();
