import { Capacitor } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { toLocalDateKey } from './storage';
import type { ProgressPhotoEntry } from './types';

export const VAULT_DIR = 'progress-vault';

export interface CompressedImageResult {
  base64Data: string;
  dataUrl: string;
  mimeType: 'image/webp' | 'image/jpeg';
  ext: 'webp' | 'jpg';
}

export interface VaultFilesystemAdapter {
  writeFile(opts: {
    directory: Directory;
    path: string;
    data: string;
    recursive?: boolean;
  }): Promise<unknown>;
  readFile(opts: { directory: Directory; path: string }): Promise<{ data: string | Blob }>;
  deleteFile(opts: { directory: Directory; path: string }): Promise<void>;
}

function encodeCanvasBestFormat(canvas: HTMLCanvasElement): CompressedImageResult {
  let dataUrl = canvas.toDataURL('image/webp', 0.8);
  let mimeType: 'image/webp' | 'image/jpeg' = 'image/webp';
  let ext: 'webp' | 'jpg' = 'webp';

  // Safari/iOS WebKit silently falls back to image/png if WebP encode is unsupported
  if (!dataUrl.startsWith('data:image/webp')) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    mimeType = 'image/jpeg';
    ext = 'jpg';
  }

  const base64Data = dataUrl.split(',')[1] ?? '';
  return { base64Data, dataUrl, mimeType, ext };
}

/**
 * Capture a live frame directly from the in-app <video> stream onto <canvas> (<=1080px).
 * Never touches system Photos Album / CameraRoll.
 */
export function captureVideoFrameCompressed(
  video: HTMLVideoElement,
  mirror = false,
  maxDimension = 1080
): CompressedImageResult {
  const srcW = video.videoWidth || 720;
  const srcH = video.videoHeight || 960;
  const scale = Math.min(1, maxDimension / Math.max(srcW, srcH, 1));
  const targetW = Math.max(1, Math.round(srcW * scale));
  const targetH = Math.max(1, Math.round(srcH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas không khả dụng');

  if (mirror) {
    ctx.translate(targetW, 0);
    ctx.scale(-1, 1);
  }
  ctx.drawImage(video, 0, 0, targetW, targetH);
  return encodeCanvasBestFormat(canvas);
}

/**
 * Resize and compress any image dataURL onto an offscreen canvas (<=1080px).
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

  return encodeCanvasBestFormat(canvas);
}

/** Pick a local image file purely via browser file input (never writes to Photos Album). */
export function pickLocalImageFile(): Promise<string | null> {
  return new Promise<string | null>((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/*';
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

/**
 * Persist compressed photo strictly inside private app sandbox Directory.Data.
 */
export async function saveCompressedVaultPhoto(options: {
  compressed: CompressedImageResult;
  note?: string;
  totalRepsThatDay: number;
  nowMs?: number;
  fs?: VaultFilesystemAdapter;
  isNative?: boolean;
}): Promise<ProgressPhotoEntry> {
  const nowMs = options.nowMs ?? Date.now();
  const id = `photo_${nowMs}_${Math.random().toString(36).slice(2, 6)}`;
  const fileName = `${id}.${options.compressed.ext}`;
  const isNative = options.isNative ?? Capacitor.isNativePlatform();
  const fsAdapter = options.fs ?? Filesystem;

  if (isNative || options.fs) {
    await fsAdapter.writeFile({
      directory: Directory.Data,
      path: `${VAULT_DIR}/${fileName}`,
      data: options.compressed.base64Data,
      recursive: true
    });
  }

  return {
    id,
    dateKey: toLocalDateKey(nowMs),
    timestamp: nowMs,
    fileName,
    mimeType: options.compressed.mimeType,
    ...(options.note?.trim() ? { note: options.note.trim() } : {}),
    totalRepsThatDay: options.totalRepsThatDay,
    // Keep Capacitor Preferences (iOS UserDefaults) lean by omitting inlineDataUrl on native platforms
    ...(!isNative ? { inlineDataUrl: options.compressed.dataUrl } : {})
  };
}

export async function saveVaultPhoto(options: {
  sourceSrc: string;
  note?: string;
  totalRepsThatDay: number;
  nowMs?: number;
  fs?: VaultFilesystemAdapter;
  isNative?: boolean;
}): Promise<ProgressPhotoEntry> {
  const compressed = await compressImageFromSrc(options.sourceSrc);
  return saveCompressedVaultPhoto({
    compressed,
    note: options.note,
    totalRepsThatDay: options.totalRepsThatDay,
    nowMs: options.nowMs,
    fs: options.fs,
    isNative: options.isNative
  });
}

export async function loadVaultPhotoSrc(
  entry: ProgressPhotoEntry,
  fs: VaultFilesystemAdapter = Filesystem,
  isNative = Capacitor.isNativePlatform()
): Promise<string> {
  if (entry.inlineDataUrl) return entry.inlineDataUrl;
  if (isNative) {
    try {
      const res = await fs.readFile({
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

export async function deleteVaultPhotoFile(
  entry: ProgressPhotoEntry,
  fs: VaultFilesystemAdapter = Filesystem,
  isNative = Capacitor.isNativePlatform()
): Promise<void> {
  if (!isNative) return;
  try {
    await fs.deleteFile({
      directory: Directory.Data,
      path: `${VAULT_DIR}/${entry.fileName}`
    });
  } catch {
    // Already removed
  }
}

/** Restore inline photo binaries to native Filesystem Directory.Data during JSON backup import. */
export async function restoreVaultPhotoFiles(
  photos: readonly ProgressPhotoEntry[],
  fs: VaultFilesystemAdapter = Filesystem,
  isNative = Capacitor.isNativePlatform()
): Promise<void> {
  if (!isNative) return;
  for (const p of photos) {
    if (!p.inlineDataUrl || !p.fileName) continue;
    const b64 = p.inlineDataUrl.split(',')[1];
    if (!b64) continue;
    await fs
      .writeFile({
        directory: Directory.Data,
        path: `${VAULT_DIR}/${p.fileName}`,
        data: b64,
        recursive: true
      })
      .catch(() => {});
  }
}
