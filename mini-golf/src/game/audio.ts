import { GolfEvent } from './types';

/**
 * 100% Procedural Web Audio sound engine for Fairway 3D Mini Golf:
 * putter tap, wood/stone wall thock, pinball boing, sand brush, boost whoosh,
 * portal warp chime, water splash, authentic hollow cup rattle, and fanfare!
 */
class MiniGolfAudio {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private lastWallTime = 0;
  private lastCupBounceTime = 0;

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

  public playEvents(events: GolfEvent[]): void {
    if (!this.enabled || events.length === 0) return;
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    for (const ev of events) {
      if (ev.type === 'putt') {
        this.playPutt(ctx, now, ev.power);
      } else if (ev.type === 'wall') {
        if (now - this.lastWallTime < 0.03) continue;
        this.lastWallTime = now;
        this.playWall(ctx, now, ev.intensity);
      } else if (ev.type === 'bumper') {
        this.playBumper(ctx, now, ev.intensity);
      } else if (ev.type === 'boost') {
        this.playBoost(ctx, now);
      } else if (ev.type === 'portal') {
        this.playPortal(ctx, now);
      } else if (ev.type === 'water') {
        this.playSplash(ctx, now);
      } else if (ev.type === 'cupBounce') {
        if (now - this.lastCupBounceTime < 0.028) continue;
        this.lastCupBounceTime = now;
        this.playCupBounce(ctx, now, ev.surface, ev.intensity);
      } else if (ev.type === 'cup') {
        this.playCupDrop(ctx, now);
      }
    }
  }

  private playPutt(ctx: AudioContext, now: number, power: number): void {
    const gain = 0.08 + power * 0.28;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420 + power * 260, now);
    osc.frequency.exponentialRampToValueAtTime(125, now + 0.055);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.06);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.065);
  }

  private playWall(ctx: AudioContext, now: number, intensity: number): void {
    const gain = Math.max(0.04, Math.min(0.3, 0.05 + intensity * 0.24));
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220 + intensity * 130, now);
    osc.frequency.exponentialRampToValueAtTime(84, now + 0.07);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.08);
  }

  private playBumper(ctx: AudioContext, now: number, intensity: number): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(640 + intensity * 240, now + 0.08);
    osc.frequency.exponentialRampToValueAtTime(220, now + 0.19);
    g.gain.setValueAtTime(0.22, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  private playBoost(ctx: AudioContext, now: number): void {
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1400, now);
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(860, now + 0.18);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(filter).connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  private playPortal(ctx: AudioContext, now: number): void {
    const notes = [440, 659.25, 987.77];
    notes.forEach((f, idx) => {
      const t = now + idx * 0.045;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.25, t + 0.15);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.19);
    });
  }

  private playSplash(ctx: AudioContext, now: number): void {
    // Filtered white noise water plop + low bubble tone
    const bufferSize = Math.floor(ctx.sampleRate * 0.28);
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.35));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(900, now);
    filter.frequency.exponentialRampToValueAtTime(260, now + 0.25);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
    noise.connect(filter).connect(g).connect(ctx.destination);
    noise.start(now);

    const bloop = ctx.createOscillator();
    const bg = ctx.createGain();
    bloop.type = 'sine';
    bloop.frequency.setValueAtTime(340, now);
    bloop.frequency.exponentialRampToValueAtTime(140, now + 0.14);
    bg.gain.setValueAtTime(0.18, now);
    bg.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    bloop.connect(bg).connect(ctx.destination);
    bloop.start(now);
    bloop.stop(now + 0.16);
  }

  private playCupBounce(
    ctx: AudioContext,
    now: number,
    surface: 'rim' | 'wall' | 'floor',
    intensity: number,
  ): void {
    // Real-time impact-synchronized hollow PVC cup acoustics!
    const clamped = Math.max(0.15, Math.min(1, intensity));
    const baseFreq = surface === 'wall' ? 760 : surface === 'rim' ? 540 : 450;
    const endFreq = surface === 'wall' ? 320 : surface === 'rim' ? 230 : 185;
    const gain = (surface === 'rim' ? 0.14 : 0.22) * (0.35 + clamped * 0.65);

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = surface === 'wall' ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(baseFreq + clamped * 110, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + 0.052);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.062);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.068);

    // Subtle crisp plastic harmonic click on PVC wall/floor hits
    if (surface !== 'rim') {
      const overtone = ctx.createOscillator();
      const og = ctx.createGain();
      overtone.type = 'triangle';
      overtone.frequency.setValueAtTime(baseFreq * 1.9, now);
      overtone.frequency.exponentialRampToValueAtTime(baseFreq * 0.85, now + 0.028);
      og.gain.setValueAtTime(gain * 0.35, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
      overtone.connect(og).connect(ctx.destination);
      overtone.start(now);
      overtone.stop(now + 0.036);
    }
  }

  private playCupDrop(ctx: AudioContext, now: number): void {
    // Subtle hollow plastic resonance confirmation when ball drops past the rim
    // (individual PVC wall & floor rattles are driven in real time by playCupBounce!)
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(240, now + 0.075);
    g.gain.setValueAtTime(0.09, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.085);
  }

  public playCelebration(big = false): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = big
      ? [523.25, 659.25, 783.99, 1046.5, 1318.5]
      : [523.25, 659.25, 783.99];
    notes.forEach((f, idx) => {
      const t = now + idx * 0.075;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(0.14, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
      osc.connect(g).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    });
  }
}

export const golfAudio = new MiniGolfAudio();
