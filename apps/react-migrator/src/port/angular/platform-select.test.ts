import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { Platform } from '@symbiote-native/angular';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const buttonFiles: Record<string, string> = {
  'Button.tsx': `
    import React, { useMemo } from 'react';
    import {
      Platform,
      Pressable,
      View,
    } from 'react-native';
    import type { PropsWithChildren } from 'react';
    import type { ViewStyle } from 'react-native';

    type ButtonProps = {
      disabled?: boolean;
      onPress: () => void;
      accessibilityLabel: string;
      accessibilityHint: string;
      testID: string;
      style?: ViewStyle;
    };

    const ButtonIOS = ({
      children,
      onPress,
      disabled,
      accessibilityLabel,
      accessibilityHint,
      testID,
      style,
    }: PropsWithChildren<ButtonProps>) => {
      const accessibilityState = useMemo(() => ({ disabled }), [disabled]);
      return (
        <Pressable
          accessibilityHint={accessibilityHint}
          accessibilityLabel={accessibilityLabel}
          accessibilityRole="button"
          accessibilityState={accessibilityState}
          style={style}
          testID={testID}
          onPress={onPress}
        >
          {children}
        </Pressable>
      );
    };

    const ButtonAndroid = ({
      children,
      onPress,
      disabled,
      accessibilityLabel,
      accessibilityHint,
      testID,
      style,
    }: PropsWithChildren<ButtonProps>) => {
      const accessibilityState = useMemo(() => ({ disabled }), [disabled]);
      return (
        <Pressable
          accessibilityHint={accessibilityHint}
          accessibilityLabel={accessibilityLabel}
          accessibilityRole="button"
          accessibilityState={accessibilityState}
          style={style}
          testID={testID}
          onPress={onPress}
        >
          <View style={style}>{children}</View>
        </Pressable>
      );
    };

    export default Platform.select({
      android: ButtonAndroid,
      default: ButtonIOS,
    });
  `,
  'types.ts': `
    import type Button from './Button';
    export type ButtonSubProps = {
      button?: typeof Button;
    };
  `,
  'index.ts': `
    export { default as Button } from './Button';
    export type { ButtonSubProps } from './types';
  `,
};

describe('Angular Platform.select over incompatible component classes', () => {
  it('widens Platform.select to the union of ported branch classes and passes strict AOT', async () => {
    const port = portSource(
      'platform-select-button',
      buttonFiles,
      PORT_TARGET.angular,
    );
    const code = readFileSync(join(port.outDir, 'Button.ts'), 'utf8');
    expect(code).toContain(
      'Platform.select<typeof ButtonAndroid | typeof ButtonIOS>({',
    );

    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['Button.ts', 'types.ts'], aotDir);

    const mod = await import(pathToFileURL(join(aotDir, 'Button.js')).href);
    expect(mod.default).toBe(
      Platform.OS === 'android' ? mod.ButtonAndroid : mod.ButtonIOS,
    );
  });

  it('leaves foreign, shadowed, mixed, and explicitly typed Platform.select calls untouched', () => {
    const negativeFiles: Record<string, string> = {
      'foreign.tsx': `
        import React from 'react';
        import { View } from 'react-native';
        import { Platform } from './fake-platform';
        const A = () => <View />;
        const B = () => <View><View /></View>;
        export default Platform.select({ android: A, default: B });
      `,
      'fake-platform.ts': `
        export const Platform = { select: <T>(spec: Record<string, T>) => spec.default };
      `,
      'shadowed.tsx': `
        import React from 'react';
        import { Platform as RNPlatform, View } from 'react-native';
        const Platform = { select: <T>(spec: Record<string, T>) => spec.default };
        const A = () => <View />;
        const B = () => <View><View /></View>;
        export const keep = RNPlatform.OS;
        export default Platform.select({ android: A, default: B });
      `,
      'mixed.tsx': `
        import React from 'react';
        import { Platform, View } from 'react-native';
        const A = () => <View />;
        const other = () => 1;
        export default Platform.select({ android: A, default: other });
      `,
      'typed.tsx': `
        import React from 'react';
        import { Platform, View } from 'react-native';
        const A = () => <View />;
        const B = () => <View><View /></View>;
        export default Platform.select<typeof A | typeof B>({ android: A, default: B });
      `,
      'index.ts': `
        export { default as foreign } from './foreign';
        export { default as shadowed } from './shadowed';
        export { default as mixed } from './mixed';
        export { default as typed } from './typed';
      `,
    };
    const port = portSource(
      'platform-select-negative',
      negativeFiles,
      PORT_TARGET.angular,
    );
    expect(readFileSync(join(port.outDir, 'foreign.ts'), 'utf8')).toContain(
      'Platform.select({',
    );
    expect(readFileSync(join(port.outDir, 'shadowed.ts'), 'utf8')).toContain(
      'Platform.select({',
    );
    expect(readFileSync(join(port.outDir, 'mixed.ts'), 'utf8')).toContain(
      'Platform.select({',
    );
    expect(readFileSync(join(port.outDir, 'typed.ts'), 'utf8')).toContain(
      'Platform.select<typeof A | typeof B>({',
    );
  });
});
