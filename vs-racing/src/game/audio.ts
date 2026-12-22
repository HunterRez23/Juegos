import { RaceAudioTelemetry } from './physics';

class RaceAudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private running = false;

  private engineOscA: OscillatorNode | null = null;
  private engineOscB: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  private screechGain: GainNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;

  private nitroGain: GainNode | null = null;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.stopContinuous();
    }
  }

  private ensureContext(): AudioContext | null {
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
    return this.ctx;
  }

  public startContinuous(): void {
    const ctx = this.ensureContext();
    if (!ctx || this.running) return;
    this.running = true;

    const now = ctx.currentTime;

    // Dual-oscillator sport engine synth
    const oscA = ctx.createOscillator();
    const oscB = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();

    oscA.type = 'sawtooth';
    oscB.type = 'triangle';
    oscA.frequency.setValueAtTime(68, now);
    oscB.frequency.setValueAtTime(136, now);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320, now);
    filter.Q.setValueAtTime(3.2, now);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(0.045, now + 0.25);

    oscA.connect(filter);
    oscB.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);

    oscA.start(now);
    oscB.start(now);

    this.engineOscA = oscA;
    this.engineOscB = oscB;
    this.engineFilter = filter;
    this.engineGain = gain;

    // Shared white noise buffer for tire screech & nitro whoosh
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i += 1) {
      data[i] = Math.random() * 2 - 1;
    }

    const screechSrc = ctx.createBufferSource();
    screechSrc.buffer = noiseBuffer;
    screechSrc.loop = true;

    const screechFilter = ctx.createBiquadFilter();
    screechFilter.type = 'bandpass';
    screechFilter.frequency.setValueAtTime(1350, now);
    screechFilter.Q.setValueAtTime(4.5, now);

    const screechGain = ctx.createGain();
    screechGain.gain.setValueAtTime(0.0001, now);

    screechSrc.connect(screechFilter);
    screechFilter.connect(screechGain);
    screechGain.connect(ctx.destination);
    screechSrc.start(now);

    this.screechFilter = screechFilter;
    this.screechGain = screechGain;

    const nitroSrc = ctx.createBufferSource();
    nitroSrc.buffer = noiseBuffer;
    nitroSrc.loop = true;

    const nitroFilter = ctx.createBiquadFilter();
    nitroFilter.type = 'bandpass';
    nitroFilter.frequency.setValueAtTime(480, now);
    nitroFilter.Q.setValueAtTime(1.2, now);

    const nitroGain = ctx.createGain();
    nitroGain.gain.setValueAtTime(0.0001, now);

    nitroSrc.connect(nitroFilter);
    nitroFilter.connect(nitroGain);
    nitroGain.connect(ctx.destination);
    nitroSrc.start(now);

    this.nitroGain = nitroGain;
  }

  public stopContinuous(): void {
    if (!this.running) return;
    this.running = false;
    try {
      this.engineOscA?.stop();
      this.engineOscB?.stop();
      this.engineGain?.disconnect();
      this.screechGain?.disconnect();
      this.nitroGain?.disconnect();
    } catch {
      // ignore already stopped
    }
    this.engineOscA = null;
    this.engineOscB = null;
    this.engineFilter = null;
    this.engineGain = null;
    this.screechFilter = null;
    this.screechGain = null;
    this.nitroGain = null;
  }

  public update(t: RaceAudioTelemetry, paused: boolean): void {
    if (!this.enabled) return;

    if (paused) {
      if (this.engineGain && this.ctx) {
        this.engineGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
      }
      if (this.screechGain && this.ctx) {
        this.screechGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
      }
      if (this.nitroGain && this.ctx) {
        this.nitroGain.gain.setTargetAtTime(0.0001, this.ctx.currentTime, 0.05);
      }
      return;
    }

    if (!this.running) {
      this.startContinuous();
    }

    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;

    // 4 simulated gears so RPM rises & drops authentically as speed climbs
    const r = Math.max(0, Math.min(1.3, t.speedRatio));
    const gear = r < 0.28 ? 0 : r < 0.56 ? 1 : r < 0.85 ? 2 : 3;
    const gearLocal = (r - gear * 0.25) / 0.34;
    const rpm = 0.25 + Math.max(0, Math.min(1.15, gearLocal)) * 0.85;

    const baseFreq = 58 + rpm * 128 + (t.nitroActive ? 28 : 0);
    if (this.engineOscA && this.engineOscB && this.engineFilter && this.engineGain) {
      this.engineOscA.frequency.setTargetAtTime(baseFreq, now, 0.045);
      this.engineOscB.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.045);
      this.engineFilter.frequency.setTargetAtTime(240 + rpm * 780, now, 0.05);
      this.engineGain.gain.setTargetAtTime(0.032 + r * 0.032, now, 0.06);
    }

    if (this.screechGain && this.screechFilter) {
      const screechLevel = t.drifting ? 0.022 + t.driftIntensity * 0.04 : t.offroad ? 0.018 : 0.0001;
      const screechFreq = t.offroad ? 420 : 1280 + t.driftIntensity * 420;
      this.screechFilter.frequency.setTargetAtTime(screechFreq, now, 0.05);
      this.screechGain.gain.setTargetAtTime(screechLevel, now, 0.045);
    }

    if (this.nitroGain) {
      this.nitroGain.gain.setTargetAtTime(t.nitroActive ? 0.055 : 0.0001, now, 0.05);
    }

    // One-shot cues
    if (t.countdownTick !== null) {
      this.playTone(t.countdownTick === 0 ? 880 : 440, t.countdownTick === 0 ? 0.32 : 0.14, 'triangle', 0.09);
    }
    if (t.collisionImpact > 0.1) {
      this.playTone(95, 0.12, 'sawtooth', 0.05 * t.collisionImpact);
    }
    if (t.boostPadHit) {
      this.playTone(587.3, 0.12, 'sine', 0.07, 0);
      this.playTone(880, 0.2, 'sine', 0.07, 0.05);
    }
    if (t.lapCompleted) {
      this.playTone(659.25, 0.14, 'triangle', 0.07, 0);
      this.playTone(987.77, 0.22, 'triangle', 0.07, 0.07);
    }
    if (t.raceFinished) {
      [523.25, 659.25, 783.99, 1046.5].forEach((f, idx) => {
        this.playTone(f, 0.34, 'triangle', 0.08, idx * 0.08);
      });
    }
  }

  private playTone(
    freq: number,
    durationSec: number,
    type: OscillatorType,
    volume: number,
    delaySec = 0,
  ): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(volume, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }
}

export const raceAudio = new RaceAudioEngine();
