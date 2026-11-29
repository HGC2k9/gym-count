import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

let audioCtx: AudioContext | null = null;
let popBuffer: AudioBuffer | null = null;
let loadingPromise: Promise<void> | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) audioCtx = new Ctor();
  }
  return audioCtx;
}

/** Preload and unlock pop_ding.wav on first user interaction for zero-latency iOS playback. */
export async function primeFeedbackAudio(): Promise<void> {
  const ctx = getAudioContext();
  if (!ctx) return;

  if (ctx.state === 'suspended') {
    await ctx.resume().catch(() => {});
  }
  if (popBuffer || loadingPromise) {
    await loadingPromise;
    return;
  }

  loadingPromise = (async () => {
    try {
      const res = await fetch('./pop_ding.wav');
      if (!res.ok) return;
      const arr = await res.arrayBuffer();
      popBuffer = await ctx.decodeAudioData(arr);
    } catch {
      // Fallback to HTMLAudioElement at play time
    }
  })();

  await loadingPromise;
}

export async function playRepFeedback(options: {
  sound: boolean;
  haptics: boolean;
  kind?: 'rep' | 'save' | 'pr';
}): Promise<void> {
  const kind = options.kind ?? 'rep';
  if (options.sound) {
    if (kind === 'rep') {
      void playSoftTick();
    } else if (kind === 'pr') {
      void playPopDing();
      void playPrCelebrationChime();
    } else {
      void playPopDing();
    }
  }
  if (options.haptics) {
    try {
      if (kind === 'save' || kind === 'pr') {
        await Haptics.notification({ type: NotificationType.Success });
      } else {
        await Haptics.impact({ style: ImpactStyle.Medium });
      }
    } catch {
      // Haptics unavailable on desktop web
    }
  }
}

export async function playTapHaptic(enabled: boolean): Promise<void> {
  if (!enabled) return;
  try {
    await Haptics.impact({ style: ImpactStyle.Light });
  } catch {
    // Ignore on web
  }
}

function playSoftTick(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    void ctx.resume().catch(() => {});
  }
  try {
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.025);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.028);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.03);
  } catch {
    // Ignore audio context edge failure
  }
}

function playPrCelebrationChime(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const notes = [1046.5, 1318.5, 1568.0]; // C6 - E6 - G6 major triad
    notes.forEach((freq, idx) => {
      const t0 = ctx.currentTime + 0.08 + idx * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      gain.gain.setValueAtTime(0.14, t0);
      gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + 0.24);
    });
  } catch {
    // Ignore audio context edge failure
  }
}

async function playPopDing(): Promise<void> {
  const ctx = getAudioContext();
  if (ctx) {
    if (ctx.state === 'suspended') {
      await ctx.resume().catch(() => {});
    }
    if (!popBuffer) {
      await primeFeedbackAudio();
    }
    if (popBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = popBuffer;
      src.connect(ctx.destination);
      src.start(0);
      return;
    }
  }

  try {
    const audio = new Audio('./pop_ding.wav');
    await audio.play();
  } catch {
    // Ignore autoplay restriction
  }
}
