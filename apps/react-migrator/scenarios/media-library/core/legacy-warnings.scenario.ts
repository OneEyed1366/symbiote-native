// The legacy methods upstream keeps on its current surface only to say they moved
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as library from './index';

// The current surface extends the native classes while it loads
vi.mock('./native-module', () => ({
  expoMediaLibraryNext: { Query: class {}, Asset: class {}, Album: class {} },
}));

const calls: [string, () => unknown][] = [
  ['isAvailableAsync', () => library.isAvailableAsync()],
  [
    'presentPermissionsPickerAsync',
    () => library.presentPermissionsPickerAsync(),
  ],
  ['createAssetAsync', () => library.createAssetAsync('file:///a.jpg')],
  ['saveToLibraryAsync', () => library.saveToLibraryAsync('file:///a.jpg')],
  ['addAssetsToAlbumAsync', () => library.addAssetsToAlbumAsync([], 'album')],
  [
    'removeAssetsFromAlbumAsync',
    () => library.removeAssetsFromAlbumAsync([], 'album'),
  ],
  ['deleteAssetsAsync', () => library.deleteAssetsAsync([])],
  ['getAssetInfoAsync', () => library.getAssetInfoAsync('asset')],
  ['getAlbumsAsync', () => library.getAlbumsAsync()],
  ['getAlbumAsync', () => library.getAlbumAsync('title')],
  ['createAlbumAsync', () => library.createAlbumAsync('name')],
  ['deleteAlbumsAsync', () => library.deleteAlbumsAsync([])],
  ['getAssetsAsync', () => library.getAssetsAsync()],
  ['getMomentsAsync', () => library.getMomentsAsync()],
  [
    'migrateAlbumIfNeededAsync',
    () => library.migrateAlbumIfNeededAsync('album'),
  ],
  ['albumNeedsMigrationAsync', () => library.albumNeedsMigrationAsync('album')],
  ['setAssetFavoriteAsync', () => library.setAssetFavoriteAsync('asset', true)],
  ['getAssetContentUriAsync', () => library.getAssetContentUriAsync('asset')],
  ['removeSubscription', () => library.removeSubscription({ remove: vi.fn() })],
];

describe('a method kept from the legacy surface', () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

  beforeEach(() => {
    warn.mockClear();
  });

  it.each(calls)('%s fails and names the legacy import', async (name, call) => {
    const attempt = async (): Promise<unknown> => call();

    await expect(attempt()).rejects.toThrow(
      `Method ${name} imported from "expo-media-library"`,
    );
    expect(warn).toHaveBeenCalledTimes(1);
  });
});
