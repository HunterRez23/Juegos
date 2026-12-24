import { JukeboxTrackId } from './progression';
import { PhysicsSoundEvent } from './types';

/**
 * Procedural Web Audio billiard acoustics, interactive 4-track pub Jukebox synth,
 * subtle lounge glass-clink atmosphere, and Bar Brawl arcade SFX.
 */
class BilliardAudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private noiseBuffer: AudioBuffer | null = null;
  private lastBallClickMs = 0;
  private brawlBeatTimer: number | null = null;
  private brawlBeatStep = 0;
  private jukeboxTrack: JukeboxTrackId = 'off';
  private jukeboxTimer: number | null = null;
  private jukeboxStep = 0;
  private jukeboxPausedForBrawl = false;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.stopBrawlMusic();
      this.stopJukeboxTimer();
    } else if (this.jukeboxTrack !== 'off' && !this.jukeboxPausedForBrawl) {
      this.startJukeboxTimer();
    }
  }

  public setJukeboxTrack(track: JukeboxTrackId): void {
    this.jukeboxTrack = track;
    this.stopJukeboxTimer();
    if (track !== 'off' && this.enabled && !this.jukeboxPausedForBrawl) {
      this.startJukeboxTimer();
    }
  }

  public getJukeboxTrack(): JukeboxTrackId {
    return this.jukeboxTrack;
  }

  public playCashChime(): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    for (const [f, d] of [
      [880, 0],
      [1318.5, 0.06],
    ]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + d);
      g.gain.setValueAtTime(0.08, now + d);
      g.gain.exponentialRampToValueAtTime(0.0001, now + d + 0.18);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(now + d);
      osc.stop(now + d + 0.2);
    }
  }

  private stopJukeboxTimer(): void {
    if (this.jukeboxTimer !== null && typeof window !== 'undefined') {
      window.clearInterval(this.jukeboxTimer);
      this.jukeboxTimer = null;
    }
  }

  private startJukeboxTimer(): void {
    if (!this.enabled || this.jukeboxTrack === 'off' || typeof window === 'undefined') return;
    if (this.jukeboxTimer !== null) return;
    this.jukeboxStep = 0;

    const intervalMs =
      this.jukeboxTrack === 'jazz' ? 420 : this.jukeboxTrack === 'blues' ? 320 : 280;

    // Gentle lounge chords & basslines mixed quietly under billiard acoustics!
    const jazzBass = [73.42, 82.41, 87.31, 98.0, 110.0, 98.0, 87.31, 82.41]; // Dm7 -> G7 -> Cmaj7 walk
    const jazzChords = [
      [293.66, 349.23, 440.0, 523.25],
      [246.94, 293.66, 349.23, 440.0],
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 261.63, 329.63, 392.0],
    ];
    const bluesBass = [82.41, 103.83, 123.47, 138.59, 146.83, 138.59, 123.47, 103.83];
    const synthArp = [220.0, 261.63, 329.63, 392.0, 440.0, 392.0, 329.63, 261.63];

    this.jukeboxTimer = window.setInterval(() => {
      const ctx = this.getContext();
      if (!ctx || this.jukeboxTrack === 'off') return;
      const now = ctx.currentTime;
      const step = this.jukeboxStep;
      this.jukeboxStep += 1;

      if (this.jukeboxTrack === 'jazz') {
        // Warm upright walking bass
        const bOsc = ctx.createOscillator();
        const bGain = ctx.createGain();
        bOsc.type = 'triangle';
        bOsc.frequency.setValueAtTime(jazzBass[step % jazzBass.length], now);
        bGain.gain.setValueAtTime(0.042, now);
        bGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
        bOsc.connect(bGain);
        bGain.connect(ctx.destination);
        bOsc.start(now);
        bOsc.stop(now + 0.38);

        // Soft warm Rhodes electric-piano chord every 4 beats
        if (step % 4 === 0) {
          const chord = jazzChords[Math.floor(step / 4) % jazzChords.length];
          for (const f of chord) {
            const cOsc = ctx.createOscillator();
            const cG = ctx.createGain();
            cOsc.type = 'sine';
            cOsc.frequency.setValueAtTime(f, now);
            cG.gain.setValueAtTime(0.0001, now);
            cG.gain.linearRampToValueAtTime(0.014, now + 0.05);
            cG.gain.exponentialRampToValueAtTime(0.0001, now + 1.35);
            cOsc.connect(cG);
            cG.connect(ctx.destination);
            cOsc.start(now);
            cOsc.stop(now + 1.4);
          }
        }

        // Subtle brushed ride cymbal swish
        if (this.noiseBuffer && (step % 2 === 0 || step % 4 === 3)) {
          const src = ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(5200, now);
          const ng = ctx.createGain();
          ng.gain.setValueAtTime(0.011, now);
          ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
          src.connect(hp);
          hp.connect(ng);
          ng.connect(ctx.destination);
          src.start(now);
          src.stop(now + 0.09);
        }
      } else if (this.jukeboxTrack === 'blues') {
        const shift = Math.floor(step / 16) % 3 === 1 ? 1.334 : Math.floor(step / 16) % 3 === 2 ? 1.498 : 1.0;
        const bOsc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(310, now);
        const bG = ctx.createGain();
        bOsc.type = 'sawtooth';
        bOsc.frequency.setValueAtTime(bluesBass[step % bluesBass.length] * shift, now);
        bG.gain.setValueAtTime(0.032, now);
        bG.gain.exponentialRampToValueAtTime(0.0001, now + 0.26);
        bOsc.connect(lp);
        lp.connect(bG);
        bG.connect(ctx.destination);
        bOsc.start(now);
        bOsc.stop(now + 0.28);

        if (step % 4 === 2 && this.noiseBuffer) {
          const src = ctx.createBufferSource();
          src.buffer = this.noiseBuffer;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(1400, now);
          const ng = ctx.createGain();
          ng.gain.setValueAtTime(0.018, now);
          ng.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
          src.connect(bp);
          bp.connect(ng);
          ng.connect(ctx.destination);
          src.start(now);
          src.stop(now + 0.07);
        }
      } else if (this.jukeboxTrack === 'synth') {
        const arpOsc = ctx.createOscillator();
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(1100, now);
        const aG = ctx.createGain();
        arpOsc.type = 'triangle';
        arpOsc.frequency.setValueAtTime(synthArp[step % synthArp.length], now);
        aG.gain.setValueAtTime(0.024, now);
        aG.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
        arpOsc.connect(lp);
        lp.connect(aG);
        aG.connect(ctx.destination);
        arpOsc.start(now);
        arpOsc.stop(now + 0.25);

        if (step % 4 === 0) {
          const sub = ctx.createOscillator();
          const sG = ctx.createGain();
          sub.type = 'sine';
          sub.frequency.setValueAtTime(step % 16 < 8 ? 55 : 65.41, now);
          sG.gain.setValueAtTime(0.04, now);
          sG.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
          sub.connect(sG);
          sG.connect(ctx.destination);
          sub.start(now);
          sub.stop(now + 0.95);
        }
      }

      // Rare soft distant lounge glass clink for living bar ambiance
      if (step % 23 === 11) {
        const gOsc = ctx.createOscillator();
        const gG = ctx.createGain();
        gOsc.type = 'sine';
        gOsc.frequency.setValueAtTime(3450 + Math.random() * 500, now);
        gG.gain.setValueAtTime(0.008, now);
        gG.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
        gOsc.connect(gG);
        gG.connect(ctx.destination);
        gOsc.start(now);
        gOsc.stop(now + 0.09);
      }
    }, intervalMs);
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
    this.jukeboxPausedForBrawl = true;
    this.stopJukeboxTimer();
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
    if (this.jukeboxPausedForBrawl) {
      this.jukeboxPausedForBrawl = false;
      if (this.enabled && this.jukeboxTrack !== 'off') {
        this.startJukeboxTimer();
      }
    }
  }
}

export const billiardAudio = new BilliardAudioEngine();
