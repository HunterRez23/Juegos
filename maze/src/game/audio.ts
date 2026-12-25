class ClassicMazeAudio {
  private ctx: AudioContext | null = null;
  public muted = false;
  private lastStepTime = 0;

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
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);

    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.linearRampToValueAtTime(volume, t0 + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + duration + 0.02);
  }

  public playPenStep(backtrack = false): void {
    const now = performance.now();
    if (now - this.lastStepTime < 34) return;
    this.lastStepTime = now;
    this.playTone(backtrack ? 260 : 390, 0.032, 'sine', 0.035);
  }

  public playHint(): void {
    this.playTone(587.33, 0.11, 'sine', 0.08, 0);
    this.playTone(880, 0.15, 'triangle', 0.07, 0.07);
  }

  public playSolved(): void {
    this.playTone(523.25, 0.14, 'triangle', 0.12, 0);
    this.playTone(659.25, 0.14, 'triangle', 0.12, 0.09);
    this.playTone(783.99, 0.16, 'triangle', 0.12, 0.18);
    this.playTone(1046.5, 0.36, 'sine', 0.14, 0.27);
  }
}

export const mazeAudio = new ClassicMazeAudio();
