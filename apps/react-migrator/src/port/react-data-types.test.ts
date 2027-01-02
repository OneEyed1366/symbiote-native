// A React type that describes data, not a component, stays as a type import
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const SOURCE = [
  "import React, { CSSProperties, type Ref } from 'react';",
  "import { View } from 'react-native';",
  'export type ILook = { web?: CSSProperties; handle?: Ref<number> };',
  'export type IBoxed = { box?: React.RefObject<number>; style?: React.CSSProperties };',
  'export type IDrawn = React.ExoticComponent<ILook>;',
  'export function Box({ web }: ILook) {',
  '  return <View accessibilityHint={String(web)} />;',
  '}',
].join('\n');

// The props of a codegen view are what its spec declares, so React's `ComponentProps` reads them
const SPEC = [
  "import type { HostComponent, ViewProps } from 'react-native';",
  "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
  'type NativeProps = ViewProps & { label?: string };',
  "export default codegenNativeComponent<NativeProps>('Foo') as HostComponent<NativeProps>;",
].join('\n');
const OF_VIEW = [
  "import { type ComponentProps } from 'react';",
  "import Foo from './FooNativeComponent';",
  "export type ILabel = ComponentProps<typeof Foo>['label'];",
].join('\n');

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
  'a React data type, in %s',
  target => {
    const ported = portSource(
      `react-data-types-${target}`,
      { 'index.tsx': SOURCE },
      target,
    );

    it('covers the props of a native view', () => {
      const files = { 'index.tsx': OF_VIEW, 'FooNativeComponent.ts': SPEC };
      const ofView = portSource(`react-view-props-${target}`, files, target);

      expect(statusOf(ofView, 'ILabel')).toBe('ported');
      expect(typecheckPort(ofView.outDir, target)).toEqual([]);
    });

    it('is kept, and the port passes tsc', () => {
      expect(statusOf(ported, 'ILook')).toBe('ported');
      expect(statusOf(ported, 'IBoxed')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    // Kept, it would type the port's component as a React one
    it('does not cover a React component type', () => {
      expect(statusOf(ported, 'IDrawn')).not.toBe('ported');
    });
  },
);
