// `processColor` and `setColorProcessor` are the seam every color-touching module goes through
// No function here throws: the guards return `false`, so there is no Negative group

import { afterEach, describe, expect, expectTypeOf, it } from 'vitest';
import type { IProcessedColorValue } from './index';
import {
  DynamicColorIOS,
  isOpaqueColorValue,
  isProcessableColor,
  PlatformColor,
  processColor,
  setColorProcessor,
} from './index';

describe('processColor / setColorProcessor', () => {
  afterEach(() => {
    // Restore the engine default (identity) so later tests never see a leaked processor.
    setColorProcessor(value => value);
  });

  // why: this is the whole point of the seam — every color-touching module (commit,
  // box-shadow, background-image, StatusBar) must see the SAME injected processor.
  it('runs a color through the injected processor', () => {
    setColorProcessor(value => (value === 'red' ? 0xff_00_00 : undefined));
    expect(processColor('red')).toBe(0xff_00_00);
  });

  // why: headless (no host wired a real RN processColor) must still resolve colors, just
  // unchanged, rather than throw or return undefined.
  it('defaults to identity when no processor has been installed', () => {
    expect(processColor('blue')).toBe('blue');
  });

  // react-native's `processColor` takes an optional color, which a package passes straight in
  it('takes no color, and hands none to the processor', () => {
    setColorProcessor(() => 'processed');

    expect(processColor(undefined)).toBeUndefined();
    expect(processColor(null)).toBeUndefined();
  });

  it('hands back a type an app can name, not `unknown`', () => {
    expectTypeOf(processColor('red')).toEqualTypeOf<IProcessedColorValue>();
  });

  it('an opaque PlatformColor value is routed through the processor exactly like a CSS string', () => {
    setColorProcessor(value =>
      isOpaqueColorValue(value) ? 'resolved-opaque' : undefined,
    );
    expect(processColor(PlatformColor('systemBlue'))).toBe('resolved-opaque');
  });
});

describe('PlatformColor / DynamicColorIOS — building opaque color values', () => {
  // why: PlatformColor is the public constructor for RN's semantic system colors
  // ('systemBlue', 'labelColor'); its result must be recognizable downstream as an opaque
  // color, not a CSS string, or the color seam would try to processColor() a plain string.
  it('PlatformColor produces a semantic-tagged value recognized as opaque', () => {
    const color = PlatformColor('systemBlue', 'labelColor');
    expect(isOpaqueColorValue(color)).toBe(true);
    expect(color.semantic).toEqual(['systemBlue', 'labelColor']);
  });

  // why: DynamicColorIOS's whole purpose is picking light/dark per appearance; the tuple
  // must round-trip into the opaque `dynamic` shape the seam recognizes.
  it('DynamicColorIOS carries the light/dark tuple as an opaque dynamic value', () => {
    const color = DynamicColorIOS({ light: '#fff', dark: '#000' });
    expect(isOpaqueColorValue(color)).toBe(true);
    expect(color.dynamic).toEqual({
      light: '#fff',
      dark: '#000',
      highContrastLight: undefined,
      highContrastDark: undefined,
    });
  });

  it('DynamicColorIOS carries the optional high-contrast fields when given', () => {
    const color = DynamicColorIOS({
      light: '#fff',
      dark: '#000',
      highContrastLight: '#eee',
      highContrastDark: '#111',
    });
    expect(color.dynamic).toEqual({
      light: '#fff',
      dark: '#000',
      highContrastLight: '#eee',
      highContrastDark: '#111',
    });
  });
});

describe('isOpaqueColorValue / isProcessableColor — returns false for anything not a real color', () => {
  it('isOpaqueColorValue accepts a semantic or dynamic object, rejects everything else', () => {
    expect(isOpaqueColorValue(PlatformColor('systemBlue'))).toBe(true);
    expect(
      isOpaqueColorValue(DynamicColorIOS({ light: '#fff', dark: '#000' })),
    ).toBe(true);
    // why: a CSS string is a valid color everywhere else in the system, but it is NOT an
    // "opaque" value — the seam must tell the two apart to decide whether processColor is
    // even needed.
    expect(isOpaqueColorValue('red')).toBe(false);
    expect(isOpaqueColorValue({ notAColor: true })).toBe(false);
    expect(isOpaqueColorValue(null)).toBe(false);
    expect(isOpaqueColorValue(42)).toBe(false);
  });

  // RN range checks a number and rotates 0xrrggbbaa into 0xaarrggbb
  // so a number reaching us is the author literal, and `0xff0000ff` skipped reads as blue
  it('a numeric color still needs processing - it is the author literal, not a resolved int', () => {
    expect(isProcessableColor(0xff_00_00_ff)).toBe(true);
    setColorProcessor(value =>
      value === 0xff_00_00_ff ? 0xff_ff_00_00 : undefined,
    );
    expect(processColor(0xff_00_00_ff)).toBe(0xff_ff_00_00);
    setColorProcessor(value => value);
  });

  it('isProcessableColor accepts every color form, rejects undefined', () => {
    expect(isProcessableColor('rgba(0,0,0,1)')).toBe(true);
    expect(isProcessableColor(PlatformColor('systemBlue'))).toBe(true);
    expect(isProcessableColor(0xff_00_00)).toBe(true);
    // why: `undefined` is the one value with nothing to resolve. It is how a caller spells "this
    // prop is absent", and setProp collapses it to a deleted key rather than a payload entry.
    expect(isProcessableColor(undefined)).toBe(false);
  });
});

// why: Android's ColorPropConverter reads ONLY `resource_paths` and throws "The `resource_paths`
// must be an array" on any other map. The C++ color seam hands the object to Fabric verbatim, so
// the iOS `{ semantic }` shape on Android is a red-box on the first PlatformColor, device-only.
describe('android constructors', () => {
  it('PlatformColor builds the resource_paths shape and still routes through the color seam', async () => {
    const android = await import('./index.android');
    const color = android.PlatformColor(
      '?android:attr/textColor',
      '@android:color/black',
    );
    expect(color).toEqual({
      resource_paths: ['?android:attr/textColor', '@android:color/black'],
    });
    expect(isOpaqueColorValue(color)).toBe(true);
  });

  it('DynamicColorIOS throws, as RN does off iOS', async () => {
    const android = await import('./index.android');
    expect(() =>
      android.DynamicColorIOS({ light: '#fff', dark: '#000' }),
    ).toThrow('DynamicColorIOS is not available on this platform.');
  });
});
