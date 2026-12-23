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
  private brawlBeatTimer: number | null = null;
  private brawlBeatStep = 0;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.stopBrawlMusic();
    }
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

  // ======================================================
  // BAR BRAWL ARCADE SFX & UPBEAT PUB-ROCK DRUM GROOVE
  // ======================================================

  public playBrawlBell(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const delay of [0, 0.16]) {
      for (const [freq, amp] of [
        [980, 0.14],
        [1975, 0.09],
        [2960, 0.05],
      ]) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + delay);
        g.gain.setValueAtTime(0.0001, now + delay);
        g.gain.linearRampToValueAtTime(amp, now + delay + 0.005);
        g.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.42);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now + delay);
        osc.stop(now + delay + 0.45);
      }
    }
  }

  public playPunch(heavy = false): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(heavy ? 165 : 195, now);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 36 : 48, now + (heavy ? 0.14 : 0.09));
    g.gain.setValueAtTime(heavy ? 0.28 : 0.2, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + (heavy ? 0.15 : 0.1));
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.16);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = ctx.createBiquadFilter();
      filt.type = 'bandpass';
      filt.frequency.setValueAtTime(heavy ? 950 : 1450, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(heavy ? 0.24 : 0.16, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
      src.connect(filt);
      filt.connect(ng);
      ng.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.07);
    }
  }

  public playWhoosh(): void {
    const ctx = this.getContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(950, now);
    filt.frequency.exponentialRampToValueAtTime(360, now + 0.1);
    filt.Q.setValueAtTime(1.6, now);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.08, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    src.connect(filt);
    filt.connect(ng);
    ng.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.12);
  }

  public playGlassShatter(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const clinks = [2850, 3620, 4480, 5310, 6200];
    clinks.forEach((f, idx) => {
      const delay = idx * 0.018;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f + Math.random() * 280, now + delay);
      g.gain.setValueAtTime(0.08, now + delay);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.09);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + 0.1);
    });
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(3200, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.18, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.13);
      src.connect(hp);
      hp.connect(ng);
      ng.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.14);
    }
  }

  public playWoodSnap(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(88, now + 0.09);
    g.gain.setValueAtTime(0.2, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.1);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.11);

    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1750, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.22, now);
      ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      src.connect(bp);
      bp.connect(ng);
      ng.connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.05);
    }
  }

  public playParry(perfect = false): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (!perfect) {
      this.playRailThud(0.8);
      return;
    }
    for (const [f, delay] of [
      [660, 0],
      [990, 0.045],
      [1320, 0.09],
    ]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + delay);
      g.gain.setValueAtTime(0.14, now + delay);
      g.gain.exponentialRampToValueAtTime(0.0001, now + delay + 0.18);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + delay);
      osc.stop(now + delay + 0.2);
    }
  }

  public playChalkPoof(): void {
    const ctx = this.getContext();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(1400, now);
    const ng = ctx.createGain();
    ng.gain.setValueAtTime(0.16, now);
    ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
    src.connect(lp);
    lp.connect(ng);
    ng.connect(ctx.destination);
    src.start(now);
    src.stop(now + 0.22);
  }

  public startBrawlMusic(): void {
    if (!this.enabled || typeof window === 'undefined') return;
    if (this.brawlBeatTimer !== null) return;
    this.brawlBeatStep = 0;

    // Punchy 124 BPM tavern blues-rock stomp loop (synthesized cleanly via Web Audio)
    const bassPattern = [82.41, 82.41, 98.0, 110.0, 82.41, 123.47, 110.0, 98.0];
    this.brawlBeatTimer = window.setInterval(() => {
      const ctx = this.getContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const step = this.brawlBeatStep % 8;
      this.brawlBeatStep += 1;

      // Kick drum on 0, 4, 6
      if (step === 0 || step === 4 || step === 6) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(118, now);
        osc.frequency.exponentialRampToValueAtTime(38, now + 0.09);
        g.gain.setValueAtTime(0.11, now);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
        osc.connect(g);
        g.connect(ctx.destination);
        osc.start(now);
        osc.stop(now + 0.12);
      }

      // Snare clap on 2, 6
      if ((step === 2 || step === 6) && this.noiseBuffer) {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1600, now);
        const ng = ctx.createGain();
        ng.gain.setValueAtTime(0.065, now);
        ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
        src.connect(bp);
        bp.connect(ng);
        ng.connect(ctx.destination);
        src.start(now);
        src.stop(now + 0.08);
      }

      // Gritty walking blues bass riff
      const bassOsc = ctx.createOscillator();
      const bassG = ctx.createGain();
      bassOsc.type = 'sawtooth';
      bassOsc.frequency.setValueAtTime(bassPattern[step], now);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(360, now);
      bassG.gain.setValueAtTime(0.045, now);
      bassG.gain.exponentialRampToValueAtTime(0.0001, now + 0.19);
      bassOsc.connect(lp);
      lp.connect(bassG);
      bassG.connect(ctx.destination);
      bassOsc.start(now);
      bassOsc.stop(now + 0.2);
    }, 240);
  }

  public stopBrawlMusic(): void {
    if (this.brawlBeatTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.brawlBeatTimer);
      this.brawlBeatTimer = null;
    }
  }
}

export const billiardAudio = new BilliardAudioEngine();
