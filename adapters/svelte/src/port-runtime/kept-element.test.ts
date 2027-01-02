import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { expect, it } from 'vitest';
import { portSource } from '../../../../apps/react-migrator/src/port/rules-harness';
import {
  copyStatics,
  PortedComponent,
} from '@symbiote-native/engine/port-runtime';
import { PORT_TARGET } from '../../../../apps/react-migrator/src/port/targets';
import { mergeProps } from './merge-props';

const source = {
  'index.ts':
    "export { default as Base } from './Base'; export { default as Sub } from './Sub';",
  'Base.tsx': `
    import * as React from 'react';
    export type BaseProps = { delayPressOut?: number; activeOpacity?: number };
    export default class Base extends React.Component<BaseProps> {
      static defaultProps = { delayPressOut: 0, activeOpacity: 0.85 };
      render() {
        return <view />;
      }
    }
  `,
  'Sub.tsx': `
    import * as React from 'react';
    import Base, { type BaseProps } from './Base';
    export default class Sub extends React.Component<BaseProps> {
      static defaultProps = { ...Base.defaultProps, delayPressOut: 100 };
      render() {
        return <Base {...this.props} />;
      }
    }
  `,
};

it('preserves static defaultProps on the component returned by keptElement', () => {
  const result = portSource(
    'svelte-kept-element-statics',
    source,
    PORT_TARGET.svelte,
  );
  expect(existsSync(join(result.outDir, 'kept-element.ts'))).toBe(false);
  const keptElementCode = readFileSync(
    join(dirname(fileURLToPath(import.meta.url)), 'kept-element.ts'),
    'utf8',
  );

  expect(keptElementCode).toContain('copyStatics(component, Kept)');
  expect(keptElementCode).toContain("Omit<TKept, 'prototype'>");

  const { outputText } = ts.transpileModule(keptElementCode, {
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
    },
  });
  const factory = new Function(
    'KeptView',
    'mergeProps',
    'copyStatics',
    outputText
      .replace(/^import .*$/gm, '')
      .replace('export function keptElement', 'return function keptElement'),
  );
  const keptElement = factory(() => ({}), mergeProps, copyStatics);

  class Base extends PortedComponent<Record<string, unknown>> {
    static defaultProps = { delayPressOut: 0, activeOpacity: 0.85 };
    render() {
      return null;
    }
  }

  const Wrapped = keptElement(Base);
  expect(Wrapped.defaultProps).toEqual({
    delayPressOut: 0,
    activeOpacity: 0.85,
  });
});
