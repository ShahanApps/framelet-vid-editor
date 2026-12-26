// Lightweight Web Audio ambient chord pad synchronized with active timeline clip

const CHORD_FREQUENCIES: number[][] = [
  [174.61, 220.0, 261.63, 329.63], // Fmaj7
  [196.0, 246.94, 293.66, 392.0], // G6
  [164.81, 196.0, 246.94, 329.63], // Em7
  [146.83, 174.61, 220.0, 261.63], // Dm7
];

export class AmbientPadController {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private oscs: OscillatorNode[] = [];
  private activeChordIdx = -1;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 760;
      filter.Q.value = 0.7;
      this.masterGain.connect(filter);
      filter.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  public start(clipIndex: number, targetCtx?: AudioContext, targetNode?: AudioNode) {
    const ctx = targetCtx ?? this.ensureContext();
    if (!ctx) return;

    let gain = this.masterGain;
    if (targetCtx && targetNode) {
      const g = targetCtx.createGain();
      g.gain.value = 0;
      const filter = targetCtx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 760;
      g.connect(filter);
      filter.connect(targetNode);
      gain = g;
      this.masterGain = g;
      this.ctx = targetCtx;
    }
    if (!gain) return;

    this.stopOscs();
    this.activeChordIdx = clipIndex % CHORD_FREQUENCIES.length;
    const freqs = CHORD_FREQUENCIES[this.activeChordIdx];

    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, ctx.currentTime);
      const og = ctx.createGain();
      og.gain.value = i === 0 ? 0.34 : 0.16;
      osc.connect(og);
      og.connect(gain!);
      osc.start();
      this.oscs.push(osc);
    });

    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    gain.gain.linearRampToValueAtTime(0.1, now + 0.7);
  }

  public setClip(clipIndex: number) {
    if (!this.ctx || this.oscs.length === 0) return;
    const nextIdx = clipIndex % CHORD_FREQUENCIES.length;
    if (nextIdx === this.activeChordIdx) return;
    this.activeChordIdx = nextIdx;
    const freqs = CHORD_FREQUENCIES[nextIdx];
    const now = this.ctx.currentTime;
    this.oscs.forEach((osc, i) => {
      osc.frequency.cancelScheduledValues(now);
      osc.frequency.linearRampToValueAtTime(freqs[i] ?? freqs[0], now + 0.85);
    });
  }

  public stop() {
    if (!this.ctx || !this.masterGain) return;
    try {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
      this.masterGain.gain.linearRampToValueAtTime(0, now + 0.3);
    } catch {
      // ignore if closed
    }
    const oscsToStop = this.oscs;
    this.oscs = [];
    window.setTimeout(() => {
      oscsToStop.forEach((osc) => {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // already stopped
        }
      });
    }, 340);
  }

  private stopOscs() {
    this.oscs.forEach((osc) => {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // ignore
      }
    });
    this.oscs = [];
  }

  public dispose(ownsContext = true) {
    this.stopOscs();
    if (ownsContext && this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.masterGain = null;
    }
  }
}
