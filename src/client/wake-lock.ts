import { App as CapApp } from '@capacitor/app';

/**
 * Global Always-On Wake Lock manager.
 * Combines Screen Wake Lock API, visibility/appState re-acquisition,
 * and a muted 1x1 looping canvas video fallback for iOS WKWebView.
 */
export class GlobalWakeLock {
  private sentinel: WakeLockSentinel | null = null;
  private keepAliveVideo: HTMLVideoElement | null = null;
  private started = false;

  start(): void {
    if (this.started || typeof document === 'undefined') return;
    this.started = true;

    void this.acquire();

    const onGesture = () => {
      void this.acquire();
      this.startSilentVideoFallback();
    };
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void this.acquire();
        this.startSilentVideoFallback();
      }
    });

    void CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        void this.acquire();
        this.startSilentVideoFallback();
      }
    }).catch(() => {});
  }

  async acquire(): Promise<boolean> {
    try {
      if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
        if (this.sentinel && !this.sentinel.released) return true;
        this.sentinel = await navigator.wakeLock.request('screen');
        return true;
      }
    } catch {
      // May require active user gesture on some iOS WebViews; retried on gesture/visibility
    }
    return false;
  }

  private startSilentVideoFallback(): void {
    if (typeof document === 'undefined') return;
    try {
      if (!this.keepAliveVideo) {
        const canvas = document.createElement('canvas');
        canvas.width = 2;
        canvas.height = 2;
        const ctx = canvas.getContext('2d');
        ctx?.fillRect(0, 0, 2, 2);
        const stream = canvas.captureStream?.(1);
        if (!stream) return;

        const video = document.createElement('video');
        video.setAttribute('playsinline', 'true');
        video.setAttribute('aria-hidden', 'true');
        video.muted = true;
        video.loop = true;
        video.srcObject = stream;
        video.style.cssText =
          'position:fixed;width:1px;height:1px;opacity:0.001;pointer-events:none;bottom:0;right:0;z-index:-1;';
        document.body.appendChild(video);
        this.keepAliveVideo = video;
      }
      if (this.keepAliveVideo.paused) {
        void this.keepAliveVideo.play().catch(() => {});
      }
    } catch {
      // Optional fallback
    }
  }
}
