// Leftover React APIs across non-React targets: what lowers cleanly vs what stays refused
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const NON_REACT_TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
] as const;

describe.each(NON_REACT_TARGETS)('leftover React API rules in %s', target => {
  it('ports conditional effect-hook aliases to runEffect', () => {
    const files = {
      'useIsomorphicLayoutEffect.ts': [
        "import React from 'react';",
        'const isNative = typeof globalThis !== "undefined";',
        'export const useIsomorphicLayoutEffect =',
        '  isNative ? React.useLayoutEffect : React.useEffect;',
      ].join('\n'),
      'index.ts': [
        "import { useIsomorphicLayoutEffect } from './useIsomorphicLayoutEffect';",
        'export function useMount(onMount: () => void) {',
        '  useIsomorphicLayoutEffect(() => {',
        '    onMount();',
        '  }, []);',
        '  return true;',
        '}',
      ].join('\n'),
    };
    const ported = portSource(`effect-alias/${target}`, files, target);

    expect(statusOf(ported, 'useIsomorphicLayoutEffect')).toBe('ported');
    expect(statusOf(ported, 'useMount')).toBe('ported');
    const output = readFileSync(
      join(ported.outDir, 'useIsomorphicLayoutEffect.ts'),
      'utf8',
    );
    expect(output).toContain('runEffect');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('retypes ComponentRef of type-imported DrawerLayoutAndroid to host instance', () => {
    const files = {
      'index.ts': [
        "import * as React from 'react';",
        "import type { DrawerLayoutAndroid as RNDrawerLayoutAndroid } from 'react-native';",
        'export type LegacyDrawer =',
        '  React.ComponentRef<typeof RNDrawerLayoutAndroid>;',
      ].join('\n'),
    };
    const ported = portSource(`drawer-ref/${target}`, files, target);

    expect(statusOf(ported, 'LegacyDrawer')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('retypes ComponentRef of a cast native-component wrapper to host instance', () => {
    const files = {
      'RNGestureButtonNativeComponent.ts': [
        "import { codegenNativeComponent } from 'react-native';",
        'export interface NativeProps { enabled?: boolean; }',
        "export default codegenNativeComponent<NativeProps>('RNGestureButton');",
      ].join('\n'),
      'GestureButton.ts': [
        "import type { HostComponent } from 'react-native';",
        "import RNGestureButtonNativeComponent from './RNGestureButtonNativeComponent';",
        'export interface ButtonProps { enabled?: boolean; }',
        'export const ButtonComponent =',
        '  RNGestureButtonNativeComponent as HostComponent<ButtonProps>;',
        'export default ButtonComponent;',
      ].join('\n'),
      'index.ts': [
        "import React from 'react';",
        "import GestureButton from './GestureButton';",
        "import type { ButtonProps } from './GestureButton';",
        'function wrap<R, P = unknown>(',
        '  _component: unknown,',
        '  visit: (node: R) => void,',
        ') {',
        '  return (props: P) => ({ props, visit });',
        '}',
        'export const RawButtonInner = wrap<',
        '  React.ComponentRef<typeof GestureButton>,',
        '  ButtonProps',
        '>(GestureButton, node => node.measure(() => {}));',
      ].join('\n'),
    };
    const ported = portSource(`native-button-ref/${target}`, files, target);

    expect(statusOf(ported, 'RawButtonInner')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('still refuses runtime instanceof React.Component checks', () => {
    const files = {
      'index.ts': [
        "import React from 'react';",
        'export default {',
        '  attach(view: unknown) {',
        '    return view instanceof React.Component;',
        '  },',
        '};',
      ].join('\n'),
    };
    const ported = portSource(`instanceof-component/${target}`, files, target);
    const refused = ported.entries.filter(entry => entry.status === 'refused');

    expect(refused).toHaveLength(1);
    expect(refused[0]?.reason).toBe('React API React has no rule');
  });

  it('still refuses render-less cloneElement wrappers that call React hooks', () => {
    const files = {
      'index.tsx': [
        "import React, { useCallback } from 'react';",
        'export const Wrap = ({ children }: { children?: React.ReactNode }) => {',
        '  const child = React.Children.only(children) as React.ReactElement<Record<string, unknown>>;',
        '  const onPress = useCallback(() => true, []);',
        '  return React.cloneElement(child, { onPress });',
        '};',
      ].join('\n'),
    };
    const ported = portSource(`clone-wrap/${target}`, files, target);

    expect(statusOf(ported, 'Wrap')).toBe('React API useCallback has no rule');
  });

  it('still refuses ComponentRef of a non-native component module', () => {
    const files = {
      'PlainButton.ts':
        'export default function PlainButton() { return null; }',
      'index.ts': [
        "import React from 'react';",
        "import PlainButton from './PlainButton';",
        'export type PlainRef = React.ComponentRef<typeof PlainButton>;',
      ].join('\n'),
    };
    const ported = portSource(`plain-button-ref/${target}`, files, target);

    expect(statusOf(ported, 'PlainRef')).toBe('React API React has no rule');
  });
});
