import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';
import { svelteReactivity } from './reactivity';
import { printCode } from '../codegen';
import { babelTypes as t } from '../../source-graph';

const DETECTOR = `
import React from 'react';
import { View } from 'react-native';
interface NativeProps {
  handlerTags: number[];
  virtualChildren: string[];
  style?: object;
}
const HostA = (_props: NativeProps) => <View />;
const HostB = (_props: NativeProps) => <View />;
export function NativeDetector({ handlerTags, touchAction }: { handlerTags: number[]; touchAction?: string }) {
  const NativeDetectorComponent = (handlerTags.length > 0 ? HostA : HostB) as React.FunctionComponent<NativeProps>;
  return (
    <NativeDetectorComponent
      touchAction={touchAction}
      handlerTags={handlerTags}
      style={{ flex: 1 }}
    />
  );
}
const Plain: React.FunctionComponent<{ label?: string }> = (_p: { label?: string }) => null;
export { Plain };
`;

describe('svelte cast of a cross-platform FunctionComponent', () => {
  it('relaxes required/pass-through keys only on the cast, keeping declared value types', () => {
    const { outDir } = portSource(
      'svelte-fc-cast-bag',
      { 'index.tsx': DETECTOR },
      PORT_TARGET.svelte,
    );
    const emitted = readFileSync(join(outDir, 'NativeDetector.svelte'), 'utf8');
    expect(emitted).toContain(
      'import("svelte").Component<Partial<NativeProps> & Record<string, unknown>>',
    );
    const member = t.tsPropertySignature(
      t.identifier('label'),
      t.tsTypeAnnotation(t.tsStringKeyword()),
    );
    member.optional = true;
    const labelProps = t.tsTypeLiteral([member]);
    const twins = svelteReactivity();
    const plain = twins.componentType?.(labelProps);
    const cast = twins.componentCastType?.(labelProps);
    expect(plain && printCode(plain)).toContain('Component<{');
    expect(plain && printCode(plain)).not.toContain('Partial');
    expect(cast && printCode(cast)).toContain('Partial<');

    expect(
      typecheckPort(outDir, PORT_TARGET.svelte, {}, { platform: 'ios' }),
    ).toEqual([]);
    expect(
      typecheckPort(outDir, PORT_TARGET.svelte, {}, { platform: 'android' }),
    ).toEqual([]);
  });

  it('still reports a wrong value type on a declared native prop', () => {
    const { outDir } = portSource(
      'svelte-fc-cast-bad-prop',
      {
        'index.tsx': DETECTOR.replace(
          'handlerTags={handlerTags}',
          'handlerTags={"bad"}',
        ),
      },
      PORT_TARGET.svelte,
    );
    const errors = typecheckPort(
      outDir,
      PORT_TARGET.svelte,
      {},
      { platform: 'ios' },
    );
    expect(errors.join('\n')).toContain(
      "Type 'string' is not assignable to type 'number[]'",
    );
  });
});
