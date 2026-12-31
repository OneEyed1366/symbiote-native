import '../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const source = `
import React from 'react';
import { View } from 'react-native';
class Circle extends React.Component<{ label: string }> {
  render() { return <View testID={this.props.label} />; }
}
function decorate<T extends typeof Circle>(Component: T): T {
  Component.prototype.getNativeComponent = function () { return 'native'; };
  return Component;
}
export default decorate(Circle);
`;

describe('decorated class component module loading', () => {
  for (const target of [PORT_TARGET.solid, PORT_TARGET.vueTsx]) {
    it(`preserves a writable prototype for ${target}`, () => {
      const ported = portSource(
        `prototype-${target}`,
        { 'index.tsx': source },
        target,
      );
      expect(statusOf(ported, 'Circle')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
      const code = readFileSync(join(ported.outDir, ported.entryOut), 'utf8');
      const js = transformSync(code, {
        loader: 'tsx',
        format: 'cjs',
        jsx: 'transform',
      }).code;
      const module = { exports: {} };
      runInNewContext(js, {
        module,
        exports: module.exports,
        require: (name: string) =>
          name === '@vue/runtime-core'
            ? { defineComponent: (options: object) => options }
            : {},
      });
      expect(
        Reflect.get(
          Reflect.get(module.exports, 'default').prototype,
          'getNativeComponent',
        )(),
      ).toBe('native');
    }, 30_000);
  }
});
