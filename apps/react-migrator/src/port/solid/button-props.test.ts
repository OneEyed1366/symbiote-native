import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';
import { BUTTON_REST } from './button-rest.fixture';

it('typechecks the rest and defaults forwarded through nested buttons', () => {
  const port = portSource(
    'solid-button-rest',
    { 'index.tsx': BUTTON_REST },
    PORT_TARGET.solid,
  );
  expect(statusOf(port, 'Raw')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});

it('retains React props for a component made by a local imported React factory', () => {
  const port = portSource(
    'solid-local-react-factory',
    {
      'index.ts': `
      import type { ComponentProps } from 'react';
      import { factory } from './factory';
      const Foreign = factory();
      export type Props = ComponentProps<typeof Foreign>;
      export const valid: Props = { label: 'hello' };
    `,
      'factory.ts': `
      export declare function factory(): import('react').ComponentType<{ label: string }>;
    `,
    },
    PORT_TARGET.solid,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});

it('preserves the props of a wrapped component when extracting them from its type', () => {
  const port = portSource(
    'solid-wrapped-component-props',
    {
      'index.tsx': `
      import * as React from 'react';
      import { View } from 'react-native';
      const Inner = (props: { label: string; internal?: boolean }) => <View />;
      export const Wrapper = (props: Omit<React.ComponentProps<typeof Inner>, 'internal'>) => <Inner {...props} />;
      export const Example = () => <Wrapper label="hello" />;
    `,
    },
    PORT_TARGET.solid,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});

it('extracts props from a ported component through a type-only React import', () => {
  const port = portSource(
    'solid-type-only-component-props',
    {
      'index.tsx': `
      import type { ComponentProps } from 'react';
      import { View } from 'react-native';
      const Inner = (_props: { label: string }) => <View />;
      export type Props = ComponentProps<typeof Inner>;
      export const Example = (props: Props) => <Inner {...props} />;
    `,
    },
    PORT_TARGET.solid,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});

it('keeps React props extraction for an imported React component', () => {
  const port = portSource(
    'solid-imported-react-component-props',
    {
      'index.ts': `
      import type * as React from 'react';
      import { foreignFactory } from 'foreign';
      const Foreign = foreignFactory();
      export type Props = React.ComponentProps<typeof Foreign>;
      export const valid: Props = { label: 'hello' };
    `,
      'foreign.d.ts': `
      declare module 'foreign' {
        export function foreignFactory(): import('react').ComponentType<{ label: string }>;
      }
    `,
    },
    PORT_TARGET.solid,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});

it('uses a converted component’s props for an explicitly typed animated wrapper', () => {
  const port = portSource(
    'solid-animated-component-props',
    {
      'index.tsx': `
      import * as React from 'react';
      import { Animated, View } from 'react-native';
      class Inner extends React.Component<{ label: string }> {
        render() { return <View />; }
      }
      const AnimatedInner = Animated.createAnimatedComponent<typeof Inner>(Inner);
      export const Example = () => <AnimatedInner label="hello" />;
      // @ts-expect-error label is required
      export const MissingLabel = () => <AnimatedInner />;
    `,
    },
    PORT_TARGET.solid,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});
