export interface OtaFileEntry {
  path: string;
  sha256: string;
  size: number;
}

export interface OtaManifest {
  version: string;
  buildTime: string;
  otaBaseUrl: string;
  files: OtaFileEntry[];
}

/**
 * Derive the canonical GitHub Pages base URL from a git remote URL.
 * Supports HTTPS and SSH GitHub remotes, returning an empty string when unrecognized.
 */
export function derivePagesUrlFromGitRemote(remoteUrl: string): string {
  const trimmed = remoteUrl.trim();
  if (!trimmed) return '';

  const match = trimmed.match(
    /^(?:https?:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([^/]+)\/([^/]+?)(?:\.git)?\/?$/i
  );
  if (!match) return '';

  const owner = match[1].toLowerCase();
  const repo = match[2];

  if (repo.toLowerCase() === `${owner}.github.io`) {
    return `https://${owner}.github.io/`;
  }
  return `https://${owner}.github.io/${repo}/`;
}

/**
 * Compare two semantic version strings (with optional leading "v").
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): number {
  const parse = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((part) => {
        const num = Number.parseInt(part, 10);
        return Number.isFinite(num) ? num : 0;
      });

  const pa = parse(a);
  const pb = parse(b);
  const len = Math.max(pa.length, pb.length, 3);

  for (let i = 0; i < len; i += 1) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}
