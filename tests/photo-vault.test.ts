import { Directory } from '@capacitor/filesystem';
import { describe, expect, it } from 'vitest';
import {
  VAULT_DIR,
  deleteVaultPhotoFile,
  loadVaultPhotoSrc,
  saveCompressedVaultPhoto,
  type VaultFilesystemAdapter
} from '../src/client/photo-vault';

describe('progress photo vault (in-app Directory.Data only)', () => {
  it('saves, reads, and deletes compressed photos strictly inside Directory.Data', async () => {
    const files = new Map<string, string>();
    let usedDirectory: Directory | null = null;
    const mockFs: VaultFilesystemAdapter = {
      async writeFile({ directory, path, data }) {
        usedDirectory = directory;
        files.set(`${directory}:${path}`, data);
      },
      async readFile({ directory, path }) {
        const val = files.get(`${directory}:${path}`);
        if (!val) throw new Error('not found');
        return { data: val };
      },
      async deleteFile({ directory, path }) {
        files.delete(`${directory}:${path}`);
      }
    };

    const entry = await saveCompressedVaultPhoto({
      compressed: {
        base64Data: 'QUJDRA==',
        dataUrl: 'data:image/webp;base64,QUJDRA==',
        mimeType: 'image/webp',
        ext: 'webp'
      },
      note: 'Check-in sau buổi đẩy',
      totalRepsThatDay: 145,
      nowMs: 1775800000000,
      fs: mockFs,
      isNative: true
    });

    expect(usedDirectory).toBe(Directory.Data);
    expect(entry.fileName.endsWith('.webp')).toBe(true);
    expect(entry.totalRepsThatDay).toBe(145);
    expect(files.has(`${Directory.Data}:${VAULT_DIR}/${entry.fileName}`)).toBe(true);

    const srcWithoutInline = { ...entry, inlineDataUrl: undefined };
    const loaded = await loadVaultPhotoSrc(srcWithoutInline, mockFs, true);
    expect(loaded).toBe('data:image/webp;base64,QUJDRA==');

    await deleteVaultPhotoFile(entry, mockFs, true);
    expect(files.size).toBe(0);
  });
});
