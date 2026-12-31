// What the splash screen package does: hide it, ask if it shows, time the animation after
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
import { macrotask } from '../../shared/mounted-hook.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import {
  BRANDED,
  MANIFEST,
  fire,
  native,
  partsOf,
  recordAt,
} from '../hide-animation.fixture';
import { hide, isVisible, useHideAnimation } from './index';

vi.mock('./native-module', () => ({ bootSplash: native }));

const LIGHT_LOGO = 11;
const DARK_LOGO = 12;
const LIGHT_BRAND = 21;
const DARK_BRAND = 22;

const mount = hookScreen(mountTarget);

beforeEach(() => {
  native.getConstants.mockReturnValue({ darkModeEnabled: false });
  native.hide.mockClear();
});

describe('hide and isVisible', () => {
  it('hides without a fade unless one is asked for', async () => {
    await hide();
    await hide({ fade: true });

    expect(native.hide.mock.calls).toEqual([[false], [true]]);
  });

  it('answers what the native splash shows now', () => {
    native.isVisible.mockReturnValueOnce(false);

    expect(isVisible()).toBe(false);
    expect(isVisible()).toBe(true);
  });
});

describe('the props of the hide animation', () => {
  it('paints the background of the mode the device is in', () => {
    const config = { manifest: MANIFEST, animate: vi.fn() };
    const light = mount(() => useHideAnimation(config));
    native.getConstants.mockReturnValue({ darkModeEnabled: true });
    const dark = mount(() => useHideAnimation(config));

    expect(recordAt(partsOf(light).container, 'style').backgroundColor).toBe(
      '#fff',
    );
    expect(recordAt(partsOf(dark).container, 'style').backgroundColor).toBe(
      '#000',
    );
  });

  it('takes the dark logo in dark mode, and the plain one otherwise', () => {
    const config = {
      manifest: MANIFEST,
      animate: vi.fn(),
      logo: LIGHT_LOGO,
      darkLogo: DARK_LOGO,
    };
    const light = mount(() => useHideAnimation(config));
    native.getConstants.mockReturnValue({ darkModeEnabled: true });
    const dark = mount(() => useHideAnimation(config));

    expect(partsOf(light).logo.source).toBe(LIGHT_LOGO);
    expect(partsOf(dark).logo.source).toBe(DARK_LOGO);
  });
});

describe('when the animation runs', () => {
  it('waits for the layout and the logo, then hides and animates once', async () => {
    const animate = vi.fn();
    const mounted = mount(() =>
      useHideAnimation({ manifest: MANIFEST, animate, logo: LIGHT_LOGO }),
    );
    const { container, logo } = partsOf(mounted);

    fire(container, 'onLayout');
    await macrotask();
    expect(animate).not.toHaveBeenCalled();

    fire(logo, 'onLoadEnd');
    fire(logo, 'onLoadEnd');
    await macrotask();

    expect(native.hide.mock.calls).toEqual([[false]]);
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it('needs only the layout when there is no logo to wait for', async () => {
    const animate = vi.fn();
    const mounted = mount(() =>
      useHideAnimation({ manifest: MANIFEST, animate }),
    );

    fire(partsOf(mounted).container, 'onLayout');
    await macrotask();

    expect(animate).toHaveBeenCalledTimes(1);
  });

  it('holds the animation while the app says it is not ready', async () => {
    const animate = vi.fn();
    const mounted = mount(() =>
      useHideAnimation({ manifest: MANIFEST, animate, ready: false }),
    );

    fire(partsOf(mounted).container, 'onLayout');
    await macrotask();

    expect(animate).not.toHaveBeenCalled();
  });

  it('goes without the animation when the native hide fails', async () => {
    native.hide.mockRejectedValueOnce(new Error('no splash'));
    const animate = vi.fn();
    const mounted = mount(() =>
      useHideAnimation({ manifest: MANIFEST, animate }),
    );

    fire(partsOf(mounted).container, 'onLayout');
    await macrotask();

    expect(animate).not.toHaveBeenCalled();
  });
});

describe('the brand under the logo', () => {
  it('waits for the brand as well as the layout and the logo', async () => {
    const animate = vi.fn();
    const mounted = mount(() =>
      useHideAnimation({
        manifest: BRANDED,
        animate,
        logo: LIGHT_LOGO,
        brand: LIGHT_BRAND,
      }),
    );
    const { container, logo, brand } = partsOf(mounted);

    fire(container, 'onLayout');
    fire(logo, 'onLoadEnd');
    await macrotask();
    expect(animate).not.toHaveBeenCalled();

    fire(brand, 'onLoadEnd');
    await macrotask();

    expect(animate).toHaveBeenCalledTimes(1);
  });

  it('takes the dark brand in dark mode, and the plain one otherwise', () => {
    const config = {
      manifest: BRANDED,
      animate: vi.fn(),
      brand: LIGHT_BRAND,
      darkBrand: DARK_BRAND,
    };
    const light = mount(() => useHideAnimation(config));
    native.getConstants.mockReturnValue({ darkModeEnabled: true });
    const dark = mount(() => useHideAnimation(config));

    expect(partsOf(light).brand.source).toBe(LIGHT_BRAND);
    expect(partsOf(dark).brand.source).toBe(DARK_BRAND);
  });
});
