import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const nonReactTargets = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.svelte,
  PORT_TARGET.solid,
] as const;

it.each(nonReactTargets)(
  'rewrites ambient 3-level React.JSX.Element in prop types for %s',
  target => {
    const port = portSource(
      `react-jsx-element-ambient-${target}`,
      {
        'types.ts': `
        export type ToolbarProps = {
          content?: React.JSX.Element | null;
          blur?: React.JSX.Element | null;
        };`,
        'index.tsx': `
        import { View } from 'react-native';
        import type { ToolbarProps } from './types';
        export function Toolbar({ content = null, blur = null }: ToolbarProps) {
          return <View>{content}{blur}</View>;
        }`,
      },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each(nonReactTargets)(
  'rewrites imported namespace React.JSX.Element in prop types for %s',
  target => {
    const port = portSource(
      `react-jsx-element-imported-${target}`,
      {
        'types.ts': `
        import type * as React from 'react';
        export type ToolbarProps = {
          content?: React.JSX.Element | null;
        };`,
        'index.tsx': `
        import { View } from 'react-native';
        import type { ToolbarProps } from './types';
        export function Toolbar({ content = null }: ToolbarProps) {
          return <View>{content}</View>;
        }`,
      },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
