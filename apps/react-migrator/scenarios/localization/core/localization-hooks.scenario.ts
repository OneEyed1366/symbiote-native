// The hooks that follow the device's locales and calendars as the user changes them
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { hookScreen } from '../../shared/hook-screen.fixture';
import { macrotask } from '../../shared/mounted-hook.fixture';
// No such file: the oracle puts the mount of the framework it is running here
import { mountTarget } from '../../shared/mount-target.fixture';
import { getCalendars, getLocales, useCalendars, useLocales } from './index';

const PL = [{ languageTag: 'pl-PL', regionCode: 'PL' }];
const DE = [{ languageTag: 'de-DE', regionCode: 'DE' }];
const GREGORY = [{ calendar: 'gregory', firstWeekday: 1 }];
const HEBREW = [{ calendar: 'hebrew', firstWeekday: 7 }];

const LOCALE_EVENT = 'onLocaleSettingsChanged';
const CALENDAR_EVENT = 'onCalendarSettingsChanged';

// The native module holds one stream of events per kind of setting, each with the listeners on it
const native = vi.hoisted(() => {
  const listeners = new Map<string, (() => void)[]>();
  return {
    module: {
      getLocales: vi.fn(),
      getCalendars: vi.fn(),
      addListener: vi.fn((event: string, listener: () => void) => {
        listeners.set(event, [...(listeners.get(event) ?? []), listener]);
        return { remove: vi.fn() };
      }),
    },
    forget: () => listeners.clear(),
    fire: (event: string) => listeners.get(event)?.forEach(call => call()),
  };
});

vi.mock('./native-module', () => ({ expoLocalization: native.module }));

const { addListener } = native.module;
const mountScreen = hookScreen(mountTarget);

// A hook subscribes once its screen has settled, so a case acts after that
async function mount(hook: () => unknown) {
  const mounted = mountScreen(hook);
  await macrotask();
  return mounted;
}

beforeEach(() => {
  native.forget();
  addListener.mockClear();
  native.module.getLocales.mockReturnValue(PL);
  native.module.getCalendars.mockReturnValue(GREGORY);
});

describe('getLocales and getCalendars', () => {
  it('hand back what the device reports', () => {
    expect(getLocales()).toEqual(PL);
    expect(getCalendars()).toEqual(GREGORY);
  });
});

describe('useLocales', () => {
  it('reads the locales of the device as it mounts', async () => {
    const mounted = await mount(() => useLocales());

    expect(mounted.read()).toEqual(PL);
  });

  it('reads them again when the locale settings change', async () => {
    const mounted = await mount(() => useLocales());
    native.module.getLocales.mockReturnValue(DE);

    native.fire(LOCALE_EVENT);
    await macrotask();

    expect(mounted.read()).toEqual(DE);
  });

  it('stays as it is when only the calendar settings change', async () => {
    const mounted = await mount(() => useLocales());
    native.module.getLocales.mockReturnValue(DE);

    native.fire(CALENDAR_EVENT);
    await macrotask();

    expect(mounted.read()).toEqual(PL);
  });

  it('stops listening when it is unmounted', async () => {
    const mounted = await mount(() => useLocales());
    const { value: subscription } = addListener.mock.results[0];

    mounted.unmount();

    expect(subscription.remove).toHaveBeenCalledTimes(1);
  });
});

describe('useCalendars', () => {
  it('reads the calendars of the device as it mounts', async () => {
    const mounted = await mount(() => useCalendars());

    expect(mounted.read()).toEqual(GREGORY);
  });

  it('reads them again when the calendar settings change', async () => {
    const mounted = await mount(() => useCalendars());
    native.module.getCalendars.mockReturnValue(HEBREW);

    native.fire(CALENDAR_EVENT);
    await macrotask();

    expect(mounted.read()).toEqual(HEBREW);
  });

  it('stops listening when it is unmounted', async () => {
    const mounted = await mount(() => useCalendars());
    const { value: subscription } = addListener.mock.results[0];

    mounted.unmount();

    expect(subscription.remove).toHaveBeenCalledTimes(1);
  });
});
