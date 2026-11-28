import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import { derivePagesUrlFromGitRemote, type OtaFileEntry, type OtaManifest } from './src/shared/ota-utils';

const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'package.json'), 'utf8')) as {
  version: string;
};

function resolveGitPagesUrl(): string {
  if (process.env.OTA_BASE_URL) return process.env.OTA_BASE_URL;
  try {
    const remote = execSync('git remote get-url origin', {
      cwd: __dirname,
      stdio: ['ignore', 'pipe', 'ignore']
    })
      .toString()
      .trim();
    return derivePagesUrlFromGitRemote(remote);
  } catch {
    return '';
  }
}

function collectFiles(rootDir: string, currentDir = rootDir): OtaFileEntry[] {
  const entries: OtaFileEntry[] = [];
  for (const dirent of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const fullPath = path.join(currentDir, dirent.name);
    if (dirent.isDirectory()) {
      entries.push(...collectFiles(rootDir, fullPath));
      continue;
    }
    const relPath = path.relative(rootDir, fullPath).split(path.sep).join('/');
    if (relPath === 'version.json') continue;
    const data = fs.readFileSync(fullPath);
    const sha256 = createHash('sha256').update(data).digest('hex');
    entries.push({ path: relPath, sha256, size: data.byteLength });
  }
  return entries.sort((a, b) => a.path.localeCompare(b.path));
}

function otaManifestPlugin(version: string, otaBaseUrl: string): Plugin {
  let outDir = 'dist';
  return {
    name: 'gym-count-ota-manifest',
    configResolved(resolved) {
      outDir = path.resolve(resolved.root, resolved.build.outDir);
    },
    closeBundle() {
      if (!fs.existsSync(outDir)) return;
      const manifest: OtaManifest = {
        version,
        buildTime: new Date().toISOString(),
        otaBaseUrl,
        files: collectFiles(outDir)
      };
      fs.writeFileSync(path.join(outDir, 'version.json'), JSON.stringify(manifest, null, 2));
    }
  };
}

const otaBaseUrl = resolveGitPagesUrl();

export default defineConfig({
  base: './',
  resolve: process.env.VITEST
    ? undefined
    : {
        // Use external WASM build of onnxruntime-web so Vite avoids duplicating the 29MB .wasm into dist/assets/
        conditions: ['onnxruntime-web-use-extern-wasm', 'import', 'module', 'browser', 'default']
      },
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __OTA_BASE_URL__: JSON.stringify(otaBaseUrl)
  },
  plugins: [otaManifestPlugin(pkg.version, otaBaseUrl)],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false
  }
});
