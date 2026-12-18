// Font loading and `useFonts` under the shared cases, on upstream and every copy
import { vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { FakeAsset, describeFont, native } from '../font.fixture';
import {
  getLoadedFonts,
  isLoaded,
  isLoading,
  loadAsync,
  unloadAllAsync,
  unloadAsync,
  useFonts,
} from './index';

vi.mock('./native-modules', () => ({ expoFontLoader: native }));
// The asset package has native parts, and only resolves a source to a file here
vi.mock('@symbiote-native/asset', () => ({ Asset: FakeAsset }));

describeFont(
  {
    loadAsync,
    isLoaded,
    isLoading,
    getLoadedFonts,
    unloadAsync,
    unloadAllAsync,
    useFonts,
  },
  hookScreen(mountTarget),
);
