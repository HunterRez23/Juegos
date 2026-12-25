import { MazeSoundEvent } from './types';

class MazeAudioSynth {
  private ctx: AudioContext | null = null;
  public muted = false;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return null;
      this.ctx = new Ctx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0,
    endFreq?: number,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t0 + duration);
    }

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  public playEvents(events: MazeSoundEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'gem':
          this.playTone(660, 0.12, 'triangle', 0.14, 0);
          this.playTone(990, 0.16, 'sine', 0.12, 0.06);
          break;
        case 'time':
          this.playTone(523.25, 0.12, 'sine', 0.14, 0);
          this.playTone(659.25, 0.12, 'sine', 0.14, 0.06);
          this.playTone(1046.5, 0.2, 'triangle', 0.13, 0.12);
          break;
        case 'key':
          this.playTone(587.33, 0.14, 'triangle', 0.16, 0);
          this.playTone(880, 0.16, 'triangle', 0.15, 0.08);
          this.playTone(1174.66, 0.28, 'sine', 0.14, 0.16);
          break;
        case 'portalUnlock':
          this.playTone(440, 0.18, 'triangle', 0.16, 0);
          this.playTone(554.37, 0.18, 'triangle', 0.16, 0.09);
          this.playTone(659.25, 0.22, 'triangle', 0.16, 0.18);
          this.playTone(880, 0.42, 'sine', 0.18, 0.27);
          break;
        case 'warp':
          this.playTone(260, 0.26, 'sine', 0.16, 0, 920);
          this.playTone(520, 0.22, 'triangle', 0.1, 0.07, 1320);
          break;
        case 'dash':
          this.playTone(320, 0.14, 'sawtooth', 0.08, 0, 140);
          this.playTone(540, 0.1, 'sine', 0.07, 0.02, 780);
          break;
        case 'sonar':
          this.playTone(880, 0.34, 'sine', 0.12, 0, 620);
          this.playTone(1320, 0.24, 'sine', 0.06, 0.06, 980);
          break;
        case 'hit':
          this.playTone(150, 0.24, 'sawtooth', 0.2, 0, 52);
          this.playTone(95, 0.28, 'square', 0.12, 0.02, 42);
          break;
        case 'win':
          this.playTone(523.25, 0.16, 'triangle', 0.16, 0);
          this.playTone(659.25, 0.16, 'triangle', 0.16, 0.1);
          this.playTone(783.99, 0.18, 'triangle', 0.16, 0.2);
          this.playTone(1046.5, 0.48, 'sine', 0.18, 0.3);
          break;
        case 'lose':
          this.playTone(311.13, 0.22, 'sawtooth', 0.14, 0, 260);
          this.playTone(233.08, 0.26, 'sawtooth', 0.13, 0.18, 175);
          this.playTone(155.56, 0.42, 'triangle', 0.15, 0.36, 98);
          break;
      }
    }
  }
}

export const mazeAudio = new MazeAudioSynth();
