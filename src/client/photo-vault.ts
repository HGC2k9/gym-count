import { Camera, CameraDirection, EncodingType, MediaTypeSelection } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { toLocalDateKey } from './storage';
import type { ProgressPhotoEntry } from './types';

const VAULT_DIR = 'progress-vault';

export interface CompressedImageResult {
  base64Data: string;
  dataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg';
  ext: 'webp' | 'jpg';
}

/**
 * Resize and compress any input image URL/DataURL onto an offscreen canvas (<=1080px).
 * Uses WebP when truly supported by the WebView, otherwise falls back safely to JPEG 0.78.
 */
export async function compressImageFromSrc(
  src: string,
  maxDimension = 1080
): Promise<CompressedImageResult> {
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh'));
    el.src = src;
  });

  const scale = Math.min(1, maxDimension / Math.max(img.width, img.height, 1));
  const targetW = Math.max(1, Math.round(img.width * scale));
  const targetH = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas không khả dụng');
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let dataUrl = canvas.toDataURL('image/webp', 0.8);
  let mimeType: 'image/webp' | 'image/jpeg' = 'image/webp';
  let ext: 'webp' | 'jpg' = 'webp';

  // Safari/iOS WebKit silently falls back to image/png if WebP encoding is unsupported
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.78);
    mimeType = 'image/jpeg';
    ext = 'jpg';
  }

  const base64Data = dataUrl.split(',')[1] ?? '';
  return { base64Data, dataUrl, mimeType, ext };
}

export async function captureOrPickPhotoSrc(mode: 'camera' | 'gallery'): Promise<string | null> {
  if (Capacitor.isNativePlatform()) {
    try {
      await Camera.requestPermissions({ permissions: ['camera', 'photos'] });
      if (mode === 'camera') {
        const res = await Camera.takePhoto({
          quality: 85,
          targetWidth: 1280,
          targetHeight: 1280,
          correctOrientation: true,
          encodingType: EncodingType.JPEG,
          cameraDirection: CameraDirection.Rear,
          saveToGallery: false
        });
        if (res.webPath) return res.webPath;
        if (res.thumbnail) return `data:image/jpeg;base64,${res.thumbnail}`;
      } else {
        const res = await Camera.chooseFromGallery({
          mediaType: MediaTypeSelection.Photo,
          allowMultipleSelection: false,
          quality: 85
        });
        const first = res.results?.[0];
        if (first?.webPath) return first.webPath;
        if (first?.thumbnail) return `data:image/jpeg;base64,${first.thumbnail}`;
      }
    } catch {
      return null;
    }
  }

  // Web / Desktop / PWA file input fallback
  return new Promise<string | null>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
    if (mode === 'camera') input.setAttribute('capture', 'environment');
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) {
        resolve(null);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    };
    input.click();
  });
}

export async function saveVaultPhoto(options: {
  sourceSrc: string;
  weightKg?: number;
  note?: string;
  totalRepsThatDay: number;
  nowMs?: number;
}): Promise<ProgressPhotoEntry> {
  const nowMs = options.nowMs ?? Date.now();
  const id = `photo_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;
  const compressed = await compressImageFromSrc(options.sourceSrc);
  const fileName = `${id}.${compressed.ext}`;

  if (Capacitor.isNativePlatform()) {
    await Filesystem.writeFile({
      directory: Directory.Data,
      path: `${VAULT_DIR}/${fileName}`,
      data: compressed.base64Data,
      recursive: true
    });
  }

  return {
    id,
    dateKey: toLocalDateKey(nowMs),
    timestamp: nowMs,
    fileName,
    mimeType: compressed.mimeType,
    ...(typeof options.weightKg === 'number' && Number.isFinite(options.weightKg)
      ? { weightKg: options.weightKg }
      : {}),
    ...(options.note?.trim() ? { note: options.note.trim() } : {}),
    totalRepsThatDay: options.totalRepsThatDay,
    // Keep compact inline dataUrl for Web display & portable JSON backups
    inlineDataUrl: compressed.dataUrl
  };
}

export async function loadVaultPhotoSrc(entry: ProgressPhotoEntry): Promise<string> {
  if (entry.inlineDataUrl) return entry.inlineDataUrl;
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await Filesystem.readFile({
        directory: Directory.Data,
        path: `${VAULT_DIR}/${entry.fileName}`
      });
      const dataStr = typeof res.data === 'string' ? res.data : '';
      if (dataStr) return `data:${entry.mimeType};base64,${dataStr}`;
    } catch {
      // Missing local file
    }
  }
  return '';
}

export async function deleteVaultPhotoFile(entry: ProgressPhotoEntry): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await Filesystem.deleteFile({
      directory: Directory.Data,
      path: `${VAULT_DIR}/${entry.fileName}`
    });
  } catch {
    // Already removed
  }
}

/** Restore inline photo binaries to native Filesystem during JSON backup import. */
export async function restoreVaultPhotoFiles(photos: readonly ProgressPhotoEntry[]): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  for (const p of photos) {
    if (!p.inlineDataUrl || !p.fileName) continue;
    const b64 = p.inlineDataUrl.split(',')[1];
    if (!b64) continue;
    await Filesystem.writeFile({
      directory: Directory.Data,
      path: `${VAULT_DIR}/${p.fileName}`,
      data: b64,
      recursive: true
    }).catch(() => {});
  }
}
