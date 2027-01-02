// The Android branch of the hide animation: the logo scaled by the device, the margins of the bars
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { MANIFEST, native, partsOf, recordAt } from '../hide-animation.fixture';
import { useHideAnimation } from './index';

vi.mock('./native-module', () => ({ bootSplash: native }));
vi.mock('react-native', () => ({
  Platform: {
    OS: 'android',
    select: (spec: Record<string, unknown>) =>
      spec['android'] ?? spec['default'],
  },
}));
// The app draws under the bars only when the host says so, and these cases ask for the other way
vi.mock('react-native-is-edge-to-edge', () => ({
  isEdgeToEdge: () => false,
  controlEdgeToEdgeValues: () => undefined,
}));

const LOGO = 11;
const mount = hookScreen(mountTarget);

function mountedParts(extra: Record<string, unknown> = {}) {
  const mounted = mount(() =>
    useHideAnimation({
      manifest: MANIFEST,
      animate: vi.fn(),
      logo: LOGO,
      ...extra,
    }),
  );
  return partsOf(mounted);
}

beforeEach(() => {
  native.getConstants.mockReturnValue({ darkModeEnabled: false });
});

describe('the logo on Android', () => {
  it('scales by the ratio the device reports', () => {
    native.getConstants.mockReturnValue({ logoSizeRatio: 2 });

    const { logo } = mountedParts();

    expect(logo.style).toEqual({ width: 200, height: 100 });
  });

  it('keeps the size of the manifest when the device reports no ratio', () => {
    const { logo } = mountedParts();

    expect(logo.style).toEqual({ width: 100, height: 50 });
  });
});

describe('the container under the bars on Android', () => {
  it('is pulled up and down by the height of each bar', () => {
    native.getConstants.mockReturnValue({
      statusBarHeight: 24,
      navigationBarHeight: 48,
    });

    const style = recordAt(mountedParts().container, 'style');

    expect([style.marginTop, style.marginBottom]).toEqual([-24, -48]);
  });

  it('keeps a bar the app draws under out of its margin', () => {
    native.getConstants.mockReturnValue({
      statusBarHeight: 24,
      navigationBarHeight: 48,
    });

    const style = recordAt(
      mountedParts({ statusBarTranslucent: true }).container,
      'style',
    );

    expect([style.marginTop, style.marginBottom]).toEqual([undefined, -48]);
  });
});
