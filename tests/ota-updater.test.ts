import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  checkAndApplyOtaUpdate,
  confirmOtaBoot,
  initOtaBootGuard,
  OTA_ROLLBACK_TIMEOUT_MS,
  type OtaDeps,
  type OtaRuntimeState
} from '../src/client/ota-updater';
import { compareSemver, derivePagesUrlFromGitRemote } from '../src/shared/ota-utils';

function makeMemoryOtaDeps(overrides: Partial<OtaDeps> = {}): {
  deps: OtaDeps;
  getState: () => OtaRuntimeState;
  writtenFiles: Map<string, string | ArrayBuffer>;
  calls: { setBasePath: string[]; persisted: number; reset: number };
} {
  let state: OtaRuntimeState = {
    pendingVersion: null,
    pendingConfirmed: true,
    activeVersion: '1.0.0',
    failedVersions: [],
    lastCheckedAt: null,
    lastStatus: 'local'
  };
  const writtenFiles = new Map<string, string | ArrayBuffer>();
  const calls = { setBasePath: [] as string[], persisted: 0, reset: 0 };

  const deps: OtaDeps = {
    currentVersion: '1.0.0',
    isNativePlatform: () => true,
    fetchFn: vi.fn() as unknown as typeof fetch,
    readState: () => state,
    writeState: (next) => {
      state = next;
    },
    setServerBasePath: async (p) => {
      calls.setBasePath.push(p);
    },
    persistServerBasePath: async () => {
      calls.persisted += 1;
    },
    resetServerBasePath: async () => {
      calls.reset += 1;
    },
    writeBundleFile: async (relPath, data) => {
      writtenFiles.set(relPath, data);
    },
    getBundleDirPath: async (dir) => `/var/mobile/Containers/Data/${dir}`,
    reloadPage: vi.fn(),
    ...overrides
  };

  return { deps, getState: () => state, writtenFiles, calls };
}

describe('ota-utils', () => {
  it('derives GitHub Pages URL from HTTPS and SSH git remotes', () => {
    expect(derivePagesUrlFromGitRemote('https://github.com/HGC2k9/gym-count.git')).toBe(
      'https://hgc2k9.github.io/gym-count/'
    );
    expect(derivePagesUrlFromGitRemote('git@github.com:HGC2k9/gym-count.git')).toBe(
      'https://hgc2k9.github.io/gym-count/'
    );
    expect(derivePagesUrlFromGitRemote('https://github.com/Alice/alice.github.io.git')).toBe(
      'https://alice.github.io/'
    );
    expect(derivePagesUrlFromGitRemote('not-a-github-url')).toBe('');
  });

  it('compares semantic versions properly', () => {
    expect(compareSemver('v1.0.1', '1.0.0')).toBe(1);
    expect(compareSemver('1.10.0', '1.2.0')).toBe(1);
    expect(compareSemver('1.0.0', 'v1.0.0')).toBe(0);
    expect(compareSemver('1.0.0', '1.1.0')).toBe(-1);
  });
});

describe('OTA updater & 3s auto-rollback', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('silently ignores offline/timeout errors during background check', async () => {
    const { deps } = makeMemoryOtaDeps({
      fetchFn: vi.fn().mockRejectedValue(new Error('Network offline')) as unknown as typeof fetch
    });

    const result = await checkAndApplyOtaUpdate('https://hgc2k9.github.io/gym-count/', deps);
    expect(result.status).toBe('offline');
  });

  it('downloads updated bundle and calls setServerBasePath', async () => {
    const manifest = {
      version: '1.1.0',
      buildTime: '2026-11-27T10:00:00Z',
      otaBaseUrl: 'https://hgc2k9.github.io/gym-count/',
      files: [{ path: 'index.html', sha256: '', size: 20 }]
    };

    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.includes('version.json')) {
        return new Response(JSON.stringify(manifest), { status: 200 });
      }
      return new Response('<html>updated</html>', { status: 200 });
    });

    const { deps, getState, writtenFiles, calls } = makeMemoryOtaDeps({
      fetchFn: fetchMock as unknown as typeof fetch
    });

    const res = await checkAndApplyOtaUpdate('https://hgc2k9.github.io/gym-count/', deps);
    expect(res.status).toBe('updated');
    expect(writtenFiles.get('index.html')).toBe('<html>updated</html>');
    expect(calls.setBasePath).toEqual(['/var/mobile/Containers/Data/ota-current']);
    expect(getState().pendingVersion).toBe('1.1.0');
    expect(getState().pendingConfirmed).toBe(false);
  });

  it('auto-rolls back after 3s if OTA boot is not confirmed and blacklists failed version', async () => {
    vi.useFakeTimers();
    const { deps, getState, calls } = makeMemoryOtaDeps();
    deps.writeState({
      ...deps.readState(),
      pendingVersion: '1.1.0',
      pendingConfirmed: false
    });

    initOtaBootGuard(deps);
    await vi.advanceTimersByTimeAsync(OTA_ROLLBACK_TIMEOUT_MS + 50);

    expect(calls.reset).toBe(1);
    expect(getState().pendingVersion).toBeNull();
    expect(getState().failedVersions).toContain('1.1.0');

    // Subsequent check skips blacklisted version
    deps.fetchFn = vi.fn(async () =>
      new Response(JSON.stringify({ version: '1.1.0', files: [] }), { status: 200 })
    ) as unknown as typeof fetch;
    const retry = await checkAndApplyOtaUpdate('https://hgc2k9.github.io/gym-count/', deps);
    expect(retry.status).toBe('skipped-failed');
  });

  it('cancels rollback and persists base path when confirmOtaBoot succeeds before 3s', async () => {
    vi.useFakeTimers();
    const { deps, getState, calls } = makeMemoryOtaDeps();
    deps.writeState({
      ...deps.readState(),
      pendingVersion: '1.2.0',
      pendingConfirmed: false
    });

    initOtaBootGuard(deps);
    await confirmOtaBoot(deps);
    await vi.advanceTimersByTimeAsync(OTA_ROLLBACK_TIMEOUT_MS + 100);

    expect(calls.reset).toBe(0);
    expect(calls.persisted).toBe(1);
    expect(getState().activeVersion).toBe('1.2.0');
    expect(getState().pendingConfirmed).toBe(true);
  });

  it('performs lightweight version.json check without downloading or reloading when autoApply is false', async () => {
    const manifest = {
      version: '1.3.0',
      buildTime: '2026-11-28T10:00:00Z',
      otaBaseUrl: 'https://hgc2k9.github.io/gym-count/',
      files: [{ path: 'index.html', sha256: '', size: 20 }]
    };

    const fetchMock = vi.fn(async () => new Response(JSON.stringify(manifest), { status: 200 }));
    const { deps, writtenFiles, calls } = makeMemoryOtaDeps({
      fetchFn: fetchMock as unknown as typeof fetch
    });

    const res = await checkAndApplyOtaUpdate('https://hgc2k9.github.io/gym-count/', deps, {
      autoApply: false
    });
    expect(res.remoteVersion).toBe('1.3.0');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(writtenFiles.size).toBe(0);
    expect(calls.setBasePath).toEqual([]);
  });

  it('rejects oversized assets exceeding MAX_WEBVIEW_OTA_FILE_BYTES without partial apply', async () => {
    const manifest = {
      version: '2.3.0',
      buildTime: '2026-11-29T10:00:00Z',
      otaBaseUrl: 'https://hgc2k9.github.io/gym-count/',
      files: [
        { path: 'index.html', sha256: '', size: 120 },
        { path: 'assets/huge-video.mp4', sha256: '', size: 15 * 1024 * 1024 }
      ]
    };

    const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
      const s = String(url);
      if (s.includes('version.json')) {
        return new Response(JSON.stringify(manifest), { status: 200 });
      }
      return new Response('<html>v2.3.0</html>', { status: 200 });
    });

    const { deps, calls } = makeMemoryOtaDeps({
      fetchFn: fetchMock as unknown as typeof fetch
    });

    const res = await checkAndApplyOtaUpdate('https://hgc2k9.github.io/gym-count/', deps);
    expect(res.status).toBe('error');
    expect(calls.setBasePath).toEqual([]);
  });
});
