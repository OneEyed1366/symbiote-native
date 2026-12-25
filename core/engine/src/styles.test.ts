import { describe, expect, expectTypeOf, it } from 'vitest';
import { StyleSheet } from './style-sheet';
import type { IViewStyle } from './styles';

describe('IViewStyle stock RN properties', () => {
  it('supports display values matching stock RN LayoutStyle', () => {
    expectTypeOf<IViewStyle['display']>().toEqualTypeOf<
      'none' | 'flex' | 'contents' | undefined
    >();
    const styles = StyleSheet.create({
      contents: { display: 'contents' },
      flex: { display: 'flex' },
      none: { display: 'none' },
    });
    expect(StyleSheet.flatten(styles.contents)).toEqual({
      display: 'contents',
    });
  });

  it('supports cursor values matching stock RN CursorValue', () => {
    expectTypeOf<IViewStyle['cursor']>().toEqualTypeOf<
      'auto' | 'pointer' | undefined
    >();
    const styles = StyleSheet.create({
      auto: { cursor: 'auto' },
      pointer: { cursor: 'pointer' },
    });
    expect(StyleSheet.flatten(styles.pointer)).toEqual({ cursor: 'pointer' });
    expect(StyleSheet.flatten(styles.auto)).toEqual({ cursor: 'auto' });
  });
});
