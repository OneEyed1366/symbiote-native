import '../../slow-compile.fixture';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
import { typecheckPort } from '../../oracle/typecheck.ts';
import { parseSource, traverse } from '../../source-graph.ts';
import { commonUnionPropsOf } from './source-props.ts';
import { portSource } from '../rules-harness.ts';
import { PORT_TARGET } from '../targets.ts';

it('preserves a generic union prop when forwarding its narrowed value', () => {
  const port = portSource(
    'vue-sfc-generic-detector-union',
    {
      'index.ts': `export { Detector } from './Detector';`,
      'Native.tsx': `
      import { View } from 'react-native';
      export type NativeProps<T> = { gesture: { value: T }; enabled?: boolean };
      export function Native<T>({ gesture }: NativeProps<T>) {
        return <View testID={String(gesture.value)} />;
      }
    `,
      'Legacy.tsx': `
      import { View } from 'react-native';
      export class LegacyGesture { tag = 1; }
      export type LegacyProps = { gesture: LegacyGesture; enabled?: boolean };
      export function Legacy({ gesture }: LegacyProps) {
        return <View testID={String(gesture.tag)} />;
      }
    `,
      'Detector.tsx': `
      import { Native, type NativeProps } from './Native';
      import { Legacy, LegacyGesture, type LegacyProps } from './Legacy';
      export function Detector<T>(props: NativeProps<T> | LegacyProps) {
        if (props.gesture instanceof LegacyGesture) {
          return <Legacy {...(props as LegacyProps)} />;
        }
        return <Native {...(props as NativeProps<T>)} enabled={props.enabled} />;
      }
    `,
    },
    PORT_TARGET.vueSfc,
  );
  const filename = resolve(port.outDir, 'Detector.vue');
  const requireFromAdapter = createRequire(
    resolve('adapters/vue/metro-vue-transformer.cjs'),
  );
  const { parse, compileScript } = requireFromAdapter('@vue/compiler-sfc');
  const { descriptor } = parse(readFileSync(filename, 'utf8'), { filename });
  const compiled = compileScript(descriptor, {
    id: 'detector',
    fs: {
      fileExists: existsSync,
      readFile: (file: string) =>
        existsSync(file) ? readFileSync(file, 'utf8') : undefined,
    },
  });
  expect(compiled.content).toMatch(/gesture: \{[^}]*required: true/);
  expect(compiled.content).toMatch(/enabled: \{[^}]*required: false/);
  expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
});

it('only indexes properties present in every nested union branch', () => {
  const ast = parseSource(
    `
    type Inner<T> = { shared: T; optional?: string; missing: string } | { shared: T; optional: string };
    type Outer<T> = Inner<T> | { shared: T; optional?: string; missing: string };
    function Detector<T>(props: Outer<T> | { shared: T; optional?: string; missing: string }) {}
  `,
    'props.ts',
  );
  let found = false;
  traverse(ast, {
    FunctionDeclaration(fn) {
      found = true;
      const props = commonUnionPropsOf(
        { fn },
        { file: 'props.ts', readFile: () => ast },
      );
      expect(props?.get('shared')).toBe(true);
      expect(props?.get('optional')).toBe(false);
      expect(props?.has('missing')).toBe(false);
    },
  });
  expect(found).toBe(true);
});
