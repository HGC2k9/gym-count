import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  deleteVaultPhotoFile,
  loadVaultPhotoSrc,
  saveVaultPhoto
} from '../src/client/photo-vault';

describe('Progress Photo Vault', () => {
  beforeEach(() => {
    // Minimal Image & Canvas stubs for headless Node Vitest
    class MockImage {
      width = 1600;
      height = 1200;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_val: string) {
        queueMicrotask(() => this.onload?.());
      }
    }
    Object.defineProperty(globalThis, 'Image', { configurable: true, value: MockImage });

    const mockCtx = { drawImage: vi.fn() };
    const mockCanvas = {
      width: 0,
      height: 0,
      getContext: () => mockCtx,
      toDataURL: (mime: string) =>
        mime === 'image/webp'
          ? 'data:image/png;base64,iVBORw0KGgo=' // simulates Safari WebP fallback
          : 'data:image/jpeg;base64,TESTJPEGDATA=='
    };
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        createElement: (tag: string) => (tag === 'canvas' ? mockCanvas : {})
      }
    });
  });

  it('compresses to JPEG fallback when WebP encode is unsupported and loads offline entry', async () => {
    const entry = await saveVaultPhoto({
      sourceSrc: 'data:image/png;base64,RAW',
      weightKg: 70.2,
      note: 'Post workout',
      totalRepsThatDay: 85,
      nowMs: new Date(2026, 10, 27, 18, 0, 0).getTime()
    });

    expect(entry.mimeType).toBe('image/jpeg');
    expect(entry.fileName.endsWith('.jpg')).toBe(true);
    expect(entry.weightKg).toBe(70.2);
    expect(entry.totalRepsThatDay).toBe(85);
    expect(entry.inlineDataUrl).toBe('data:image/jpeg;base64,TESTJPEGDATA==');

    const loaded = await loadVaultPhotoSrc(entry);
    expect(loaded).toBe('data:image/jpeg;base64,TESTJPEGDATA==');

    await expect(deleteVaultPhotoFile(entry)).resolves.toBeUndefined();
  });
});
