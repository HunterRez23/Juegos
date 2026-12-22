// Pentatonic scale frequencies (C5 -> G6) for pleasant ascending tile feedback
const STEP_FREQUENCIES = [
  523.25, // C5
  587.33, // D5
  659.25, // E5
  783.99, // G5
  880.0, // A5
  1046.5, // C6
  1174.66, // D6
  1318.51, // E6
  1567.98, // G6
  1760.0, // A6
];

class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled || typeof window === 'undefined') {
      return null;
    }
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return null;
    }
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0,
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  public playSelectStep(stepIndex: number): void {
    const clamped = Math.max(0, Math.min(stepIndex, STEP_FREQUENCIES.length - 1));
    const freq = STEP_FREQUENCIES[clamped];
    this.playTone(freq, 0.085, 'sine', 0.045);
  }

  public playWordFound(streak = 1): void {
    const shift = Math.min(streak - 1, 4) * 0.045;
    const mult = Math.pow(2, shift);
    this.playTone(523.25 * mult, 0.22, 'triangle', 0.08, 0);
    this.playTone(659.25 * mult, 0.24, 'triangle', 0.075, 0.055);
    this.playTone(783.99 * mult, 0.32, 'sine', 0.08, 0.11);
  }

  public playInvalid(): void {
    this.playTone(196, 0.09, 'sine', 0.035);
    this.playTone(164.8, 0.11, 'sine', 0.03, 0.045);
  }

  public playHint(): void {
    this.playTone(880, 0.18, 'sine', 0.055, 0);
    this.playTone(1174.66, 0.26, 'sine', 0.05, 0.08);
  }

  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    notes.forEach((freq, i) => {
      this.playTone(freq, 0.38, 'triangle', 0.085, i * 0.075);
    });
  }
}

export const soundEngine = new SoundEngine();
