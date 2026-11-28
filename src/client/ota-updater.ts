import { Capacitor, WebView } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { compareSemver, type OtaManifest } from '../shared/ota-utils';

export const OTA_STATE_KEY = 'gymcount.ota_state.v1';
export const OTA_CHECK_TIMEOUT_MS = 4000;
export const OTA_ROLLBACK_TIMEOUT_MS = 3000;

export interface OtaRuntimeState {
  pendingVersion: string | null;
  pendingConfirmed: boolean;
  activeVersion: string;
  failedVersions: string[];
  cachedHashes?: Record<string, string>;
  lastCheckedAt: number | null;
  lastStatus: string;
}

export interface OtaCheckResult {
  status: 'up-to-date' | 'updated' | 'offline' | 'disabled' | 'skipped-failed' | 'error';
  currentVersion: string;
  remoteVersion?: string;
  message: string;
}

export interface OtaDeps {
  currentVersion: string;
  isNativePlatform: () => boolean;
  fetchFn: typeof fetch;
  readState: () => OtaRuntimeState;
  writeState: (state: OtaRuntimeState) => void;
  setServerBasePath: (path: string) => Promise<void>;
  persistServerBasePath: () => Promise<void>;
  resetServerBasePath: () => Promise<void>;
  writeBundleFile: (relPath: string, data: string | ArrayBuffer, isText: boolean) => Promise<void>;
  getBundleDirPath: (bundleDir: string) => Promise<string>;
  reloadPage: () => void;
}

const TEXT_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.txt', '.xml']);

function isTextAsset(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  for (const ext of TEXT_EXTS) {
    if (lower.endsWith(ext)) return true;
  }
  return false;
}

function isHeavyModelAsset(relPath: string): boolean {
  const lower = relPath.toLowerCase();
  return lower.startsWith('models/') || lower.endsWith('.wasm') || lower.endsWith('.onnx');
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x6000;
  const parts: string[] = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    parts.push(String.fromCharCode(...bytes.subarray(i, i + chunkSize)));
  }
  return btoa(parts.join(''));
}

async function sha256Hex(buffer: ArrayBuffer): Promise<string | null> {
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  try {
    const digest = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return null;
  }
}

export function getAppVersion(): string {
  return typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '1.0.0';
}

export function normalizeBaseUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
}

export function loadOtaState(currentVersion = getAppVersion()): OtaRuntimeState {
  const fallback: OtaRuntimeState = {
    pendingVersion: null,
    pendingConfirmed: true,
    activeVersion: currentVersion,
    failedVersions: [],
    lastCheckedAt: null,
    lastStatus: 'Đang dùng bản local'
  };
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(OTA_STATE_KEY) : null;
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<OtaRuntimeState>;
    return {
      ...fallback,
      ...parsed,
      failedVersions: Array.isArray(parsed.failedVersions) ? parsed.failedVersions : []
    };
  } catch {
    return fallback;
  }
}

export function saveOtaState(state: OtaRuntimeState): void {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(OTA_STATE_KEY, JSON.stringify(state));
    }
  } catch {
    // Ignore storage failure
  }
}

function stripFileScheme(uri: string): string {
  const noScheme = uri.startsWith('file://') ? uri.slice('file://'.length) : uri;
  return decodeURIComponent(noScheme);
}

export function createDefaultOtaDeps(bundleSubdir = 'ota-current'): OtaDeps {
  const currentVersion = getAppVersion();
  const webViewAny = WebView as unknown as {
    resetServerBasePath?: () => Promise<void>;
  };

  return {
    currentVersion,
    isNativePlatform: () => Capacitor.isNativePlatform(),
    fetchFn: (input, init) => fetch(input, init),
    readState: () => loadOtaState(currentVersion),
    writeState: (state) => saveOtaState(state),
    setServerBasePath: async (path) => {
      await WebView.setServerBasePath({ path });
    },
    persistServerBasePath: async () => {
      await WebView.persistServerBasePath();
    },
    resetServerBasePath: async () => {
      if (typeof webViewAny.resetServerBasePath === 'function') {
        await webViewAny.resetServerBasePath();
        return;
      }
      await WebView.setServerAssetPath({ path: 'public' });
      await WebView.persistServerBasePath();
    },
    writeBundleFile: async (relPath, data, isText) => {
      const targetPath = `${bundleSubdir}/${relPath}`;
      if (isText && typeof data === 'string') {
        await Filesystem.writeFile({
          directory: Directory.Data,
          path: targetPath,
          data,
          encoding: Encoding.UTF8,
          recursive: true
        });
      } else {
        const b64 = typeof data === 'string' ? btoa(data) : arrayBufferToBase64(data);
        await Filesystem.writeFile({
          directory: Directory.Data,
          path: targetPath,
          data: b64,
          recursive: true
        });
      }
    },
    getBundleDirPath: async (dirName) => {
      const { uri } = await Filesystem.getUri({
        directory: Directory.Data,
        path: dirName
      });
      return stripFileScheme(uri);
    },
    reloadPage: () => {
      if (typeof window !== 'undefined') window.location.reload();
    }
  };
}

let rollbackTimer: ReturnType<typeof setTimeout> | null = null;
let bootConfirmed = false;

/**
 * Arm 3-second watchdog when booting an unconfirmed OTA bundle.
 * Rolls back automatically via resetServerBasePath if app crashes or fails to confirm in 3s.
 */
export function initOtaBootGuard(deps: OtaDeps = createDefaultOtaDeps()): () => void {
  const state = deps.readState();
  bootConfirmed = false;

  if (!state.pendingVersion || state.pendingConfirmed) {
    return () => {};
  }

  let rolledBack = false;
  const triggerRollback = async (reason: string) => {
    if (bootConfirmed || rolledBack) return;
    rolledBack = true;

    const latest = deps.readState();
    const failed = latest.pendingVersion;
    const failedSet = new Set(latest.failedVersions);
    if (failed) failedSet.add(failed);

    deps.writeState({
      ...latest,
      pendingVersion: null,
      pendingConfirmed: true,
      failedVersions: Array.from(failedSet),
      lastStatus: `Đã khôi phục bản gốc sau lỗi OTA (${reason})`
    });

    try {
      if (deps.isNativePlatform()) {
        await deps.resetServerBasePath();
      } else {
        deps.reloadPage();
      }
    } catch {
      deps.reloadPage();
    }
  };

  rollbackTimer = setTimeout(() => {
    void triggerRollback('timeout 3s');
  }, OTA_ROLLBACK_TIMEOUT_MS);

  const onFatal = () => {
    void triggerRollback('runtime error');
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('error', onFatal, { once: true });
    window.addEventListener('unhandledrejection', onFatal, { once: true });
  }

  return () => {
    if (rollbackTimer) {
      clearTimeout(rollbackTimer);
      rollbackTimer = null;
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('error', onFatal);
      window.removeEventListener('unhandledrejection', onFatal);
    }
  };
}

/** Mark the active OTA bundle healthy, canceling the 3s auto-rollback watchdog. */
export async function confirmOtaBoot(deps: OtaDeps = createDefaultOtaDeps()): Promise<void> {
  bootConfirmed = true;
  if (rollbackTimer) {
    clearTimeout(rollbackTimer);
    rollbackTimer = null;
  }

  const state = deps.readState();
  if (!state.pendingVersion || state.pendingConfirmed) return;

  deps.writeState({
    ...state,
    activeVersion: state.pendingVersion,
    pendingConfirmed: true,
    lastStatus: `Đang chạy bản OTA v${state.pendingVersion}`
  });

  if (deps.isNativePlatform()) {
    await deps.persistServerBasePath().catch(() => {});
  }
}

export interface OtaCheckOptions {
  /** When false, only checks version.json lightly without downloading files or reloading WebView. */
  autoApply?: boolean;
}

const MAX_WEBVIEW_OTA_FILE_BYTES = 45 * 1024 * 1024;

/**
 * Check version.json from GitHub Pages in the background (4s timeout, silent on offline).
 * Only downloads/applies when autoApply is enabled (explicit user action).
 * Skips unchanged heavy .wasm/.onnx model binaries already matched in cache or local app bundle.
 */
export async function checkAndApplyOtaUpdate(
  otaBaseUrl: string,
  deps: OtaDeps = createDefaultOtaDeps(),
  options: OtaCheckOptions = {}
): Promise<OtaCheckResult> {
  const autoApply = options.autoApply ?? true;
  const base = normalizeBaseUrl(otaBaseUrl);
  const state = deps.readState();
  const currentVersion = state.activeVersion || deps.currentVersion;

  if (!base) {
    return {
      status: 'disabled',
      currentVersion,
      message: 'Chưa cấu hình URL GitHub Pages OTA'
    };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OTA_CHECK_TIMEOUT_MS);

  let manifest: OtaManifest;
  try {
    const res = await deps.fetchFn(`${base}version.json?t=${Date.now()}`, {
      cache: 'no-store',
      signal: controller.signal
    });
    if (!res.ok) {
      return {
        status: 'offline',
        currentVersion,
        message: 'Không thể kiểm tra cập nhật lúc này'
      };
    }
    manifest = (await res.json()) as OtaManifest;
  } catch {
    return {
      status: 'offline',
      currentVersion,
      message: 'Đang offline — bỏ qua kiểm tra OTA'
    };
  } finally {
    clearTimeout(timer);
  }

  const checkedAt = Date.now();
  if (!manifest?.version || compareSemver(manifest.version, currentVersion) <= 0) {
    deps.writeState({
      ...state,
      lastCheckedAt: checkedAt,
      lastStatus: `Đã là phiên bản mới nhất (v${currentVersion})`
    });
    return {
      status: 'up-to-date',
      currentVersion,
      remoteVersion: manifest?.version ?? currentVersion,
      message: `Đã là phiên bản mới nhất (v${currentVersion})`
    };
  }

  if (state.failedVersions.includes(manifest.version)) {
    return {
      status: 'skipped-failed',
      currentVersion,
      remoteVersion: manifest.version,
      message: `Bỏ qua bản v${manifest.version} từng lỗi trước đó`
    };
  }

  if (!autoApply) {
    deps.writeState({
      ...state,
      lastCheckedAt: checkedAt,
      lastStatus: `Có bản mới v${manifest.version} — vào Cài đặt để cập nhật`
    });
    return {
      status: 'up-to-date',
      currentVersion,
      remoteVersion: manifest.version,
      message: `Có bản mới v${manifest.version}`
    };
  }

  if (!deps.isNativePlatform()) {
    deps.writeState({
      ...state,
      lastCheckedAt: checkedAt,
      lastStatus: `Có bản mới v${manifest.version} trên GitHub Pages`
    });
    return {
      status: 'up-to-date',
      currentVersion,
      remoteVersion: manifest.version,
      message: `Phát hiện bản v${manifest.version} (OTA native chỉ áp dụng trên iOS)`
    };
  }

  try {
    const files = Array.isArray(manifest.files) ? manifest.files : [];
    const hasIndex = files.some((f) => f.path === 'index.html');
    if (!hasIndex) {
      throw new Error('Manifest thiếu index.html');
    }

    const cachedHashes: Record<string, string> = { ...(state.cachedHashes ?? {}) };

    for (const file of files) {
      const heavy = isHeavyModelAsset(file.path);
      if (heavy && file.sha256 && cachedHashes[file.path] === file.sha256) {
        // Heavy .wasm/.onnx asset with identical SHA-256 already persisted in ota-current — skip 0 MB
        continue;
      }

      if (typeof file.size === 'number' && file.size > MAX_WEBVIEW_OTA_FILE_BYTES) {
        throw new Error(`Tệp ${file.path} vượt quá giới hạn bộ nhớ WebView — vui lòng cập nhật bản .ipa mới`);
      }

      const isText = isTextAsset(file.path);
      let payload: string | ArrayBuffer | null = null;

      if (file.sha256) {
        try {
          const localRes = await deps.fetchFn(`./${file.path}`);
          if (localRes.ok) {
            const localBuf = await localRes.arrayBuffer();
            const localHash = await sha256Hex(localBuf);
            if (localHash === file.sha256) {
              payload = isText ? new TextDecoder().decode(localBuf) : localBuf;
            }
          }
        } catch {
          // Download from remote instead
        }
      }

      if (payload === null) {
        const assetController = new AbortController();
        const assetTimer = setTimeout(() => assetController.abort(), heavy ? 35000 : 15000);
        try {
          const remoteRes = await deps.fetchFn(`${base}${file.path}`, {
            cache: 'no-store',
            signal: assetController.signal
          });
          if (!remoteRes.ok) {
            throw new Error(`HTTP ${remoteRes.status} khi tải ${file.path}`);
          }
          payload = isText ? await remoteRes.text() : await remoteRes.arrayBuffer();
        } finally {
          clearTimeout(assetTimer);
        }
      }

      await deps.writeBundleFile(file.path, payload, isText);
      if (file.sha256) {
        cachedHashes[file.path] = file.sha256;
      }
      payload = null;
    }

    const bundlePath = await deps.getBundleDirPath('ota-current');
    deps.writeState({
      ...state,
      pendingVersion: manifest.version,
      pendingConfirmed: false,
      cachedHashes,
      lastCheckedAt: checkedAt,
      lastStatus: `Đang áp dụng OTA v${manifest.version}...`
    });

    await deps.setServerBasePath(bundlePath);

    return {
      status: 'updated',
      currentVersion,
      remoteVersion: manifest.version,
      message: `Đã cập nhật lên v${manifest.version}`
    };
  } catch (err) {
    deps.writeState({
      ...state,
      lastCheckedAt: checkedAt,
      lastStatus: 'Cập nhật OTA thất bại — giữ nguyên bản hiện tại'
    });
    return {
      status: 'error',
      currentVersion,
      remoteVersion: manifest.version,
      message: err instanceof Error ? err.message : 'Lỗi tải gói OTA'
    };
  }
}
