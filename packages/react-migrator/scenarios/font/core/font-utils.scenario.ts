// The text-to-image call under the shared cases, on upstream and every copy
import { vi } from 'vitest';
import { FakeAsset, native as loader } from '../font.fixture';
import { describeFontUtils, native } from '../font-utils.fixture';
import { renderToImageAsync } from './index';

// The entry loads both native modules and the asset package, so all are faked
vi.mock('./native-modules', () => ({
  expoFontLoader: loader,
  expoFontUtils: native,
}));
vi.mock('@symbiote-native/asset', () => ({ Asset: FakeAsset }));

describeFontUtils({ renderToImageAsync });
