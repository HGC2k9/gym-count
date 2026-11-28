import { App as CapApp } from '@capacitor/app';

/**
 * Global Always-On Wake Lock manager.
 * Prefers Screen Wake Lock API and only falls back to a single reusable muted canvas video
 * while foregrounded; pauses media resources cleanly when backgrounded to prevent iOS Jetsam kills.
 */
export class GlobalWakeLock {
  private sentinel: WakeLockSentinel | null = null;
  private keepAliveVideo: HTMLVideoElement | null = null;
  private keepAliveStream: MediaStream | null = null;
  private started = false;

  start(): void {
    if (this.started || typeof document === 'undefined') return;
    this.started = true;

    void this.ensureActive(false);

    const onGesture = () => {
      if (document.visibilityState === 'visible') {
        void this.ensureActive(true);
      }
    };
    window.addEventListener('pointerdown', onGesture, { passive: true });
    window.addEventListener('keydown', onGesture, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        void this.ensureActive(true);
      } else {
        this.pauseForBackground();
      }
    });

    void CapApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        void this.ensureActive(true);
      } else {
        this.pauseForBackground();
      }
    }).catch(() => {});
  }

  private async ensureActive(allowFallbackVideo: boolean): Promise<void> {
    const acquired = await this.acquire();
    if (acquired) {
      // Stop fallback stream if native Screen Wake Lock is holding the screen awake
      this.pauseFallbackVideo();
      return;
    }
    if (allowFallbackVideo) {
      this.startSilentVideoFallback();
    }
  }

  async acquire(): Promise<boolean> {
    try {
      if (typeof navigator !== 'undefined' && 'wakeLock' in navigator) {
        if (this.sentinel && !this.sentinel.released) return true;
        this.sentinel = await navigator.wakeLock.request('screen');
        return true;
      }
    } catch {
      // Requires user gesture or unsupported on older iOS WKWebView
    }
    return false;
  }

  private startSilentVideoFallback(): void {
    if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
    try {
      if (!this.keepAliveVideo) {
        const canvas = document.createElement('canvas');
        canvas.width = 2;
        canvas.height = 2;
        const ctx = canvas.getContext('2d');
        ctx?.fillRect(0, 0, 2, 2);
        // Static 0fps canvas capture avoids per-second frame allocation leaks
        const stream = canvas.captureStream?.(0);
        if (!stream) return;
        this.keepAliveStream = stream;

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

  private pauseFallbackVideo(): void {
    if (this.keepAliveVideo && !this.keepAliveVideo.paused) {
      this.keepAliveVideo.pause();
    }
  }

  private pauseForBackground(): void {
    this.pauseFallbackVideo();
    if (this.sentinel && !this.sentinel.released) {
      void this.sentinel.release().catch(() => {});
      this.sentinel = null;
    }
  }

  dispose(): void {
    this.pauseForBackground();
    if (this.keepAliveStream) {
      for (const t of this.keepAliveStream.getTracks()) t.stop();
      this.keepAliveStream = null;
    }
    if (this.keepAliveVideo) {
      this.keepAliveVideo.srcObject = null;
      this.keepAliveVideo.remove();
      this.keepAliveVideo = null;
    }
  }
}
