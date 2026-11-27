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

/** Short crisp tick beep used during Camera Setup Delay countdown. */
export async function playCountdownBeep(enabled: boolean, finalGo = false): Promise<void> {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') {
    await ctx.resume().catch(() => {});
  }
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = finalGo ? 1174.66 : 740;
  gain.gain.setValueAtTime(0.18, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + (finalGo ? 0.22 : 0.1));
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + (finalGo ? 0.23 : 0.11));
}

export async function playRepFeedback(options: {
  sound: boolean;
  haptics: boolean;
  kind?: 'rep' | 'save' | 'pr';
}): Promise<void> {
  if (options.sound) {
    void playPopDing();
  }
  if (options.haptics) {
    try {
      if (options.kind === 'save' || options.kind === 'pr') {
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
