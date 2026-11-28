import { afterEach, describe, expect, it, vi } from 'vitest';

const appListeners: Array<(state: { isActive: boolean }) => void> = [];

vi.mock('@capacitor/app', () => ({
  App: {
    addListener: vi.fn(async (_name: string, cb: (state: { isActive: boolean }) => void) => {
      appListeners.push(cb);
      return { remove: vi.fn() };
    })
  }
}));

import { GlobalWakeLock } from '../src/client/wake-lock';

describe('GlobalWakeLock', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    appListeners.length = 0;
  });

  it('acquires Screen WakeLock, releases on background, and re-acquires on resume', async () => {
    const sentinel = {
      released: false,
      release: vi.fn(async () => {
        sentinel.released = true;
      })
    };
    const requestMock = vi.fn(async () => {
      sentinel.released = false;
      return sentinel;
    });

    const docListeners = new Map<string, () => void>();
    const docStub = {
      visibilityState: 'visible',
      addEventListener: vi.fn((ev: string, cb: () => void) => docListeners.set(ev, cb))
    };

    vi.stubGlobal('navigator', { wakeLock: { request: requestMock } });
    vi.stubGlobal('document', docStub);
    vi.stubGlobal('window', { addEventListener: vi.fn() });

    const lock = new GlobalWakeLock();
    lock.start();
    await Promise.resolve();
    expect(requestMock).toHaveBeenCalledWith('screen');

    // Simulate entering background
    docStub.visibilityState = 'hidden';
    docListeners.get('visibilitychange')?.();
    expect(sentinel.release).toHaveBeenCalledTimes(1);

    // Simulate returning to foreground
    docStub.visibilityState = 'visible';
    docListeners.get('visibilitychange')?.();
    await Promise.resolve();
    expect(requestMock).toHaveBeenCalledTimes(2);

    lock.dispose();
  });

  it('activates single reusable silent canvas fallback video when wakeLock API is absent', async () => {
    const trackStop = vi.fn();
    const fakeStream = { getTracks: () => [{ stop: trackStop }] };
    const fakeVideo = {
      paused: true,
      srcObject: null as unknown,
      style: { cssText: '' },
      setAttribute: vi.fn(),
      play: vi.fn(async () => {
        fakeVideo.paused = false;
      }),
      pause: vi.fn(() => {
        fakeVideo.paused = true;
      }),
      remove: vi.fn()
    };
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: () => ({ fillRect: vi.fn() }),
      captureStream: vi.fn(() => fakeStream)
    };

    const winListeners = new Map<string, () => void>();
    vi.stubGlobal('navigator', {});
    vi.stubGlobal('document', {
      visibilityState: 'visible',
      addEventListener: vi.fn(),
      createElement: vi.fn((tag: string) => (tag === 'canvas' ? fakeCanvas : fakeVideo)),
      body: { appendChild: vi.fn() }
    });
    vi.stubGlobal('window', {
      addEventListener: vi.fn((ev: string, cb: () => void) => winListeners.set(ev, cb))
    });

    const lock = new GlobalWakeLock();
    lock.start();
    await Promise.resolve();

    // Trigger gesture while foregrounded -> creates canvas.captureStream(0) once
    winListeners.get('pointerdown')?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(fakeCanvas.captureStream).toHaveBeenCalledWith(0);
    expect(fakeVideo.play).toHaveBeenCalledTimes(1);

    // Pause when backgrounded and dispose cleanly
    appListeners[0]?.({ isActive: false });
    expect(fakeVideo.pause).toHaveBeenCalledTimes(1);

    lock.dispose();
    expect(trackStop).toHaveBeenCalledTimes(1);
    expect(fakeVideo.remove).toHaveBeenCalledTimes(1);
  });
});
