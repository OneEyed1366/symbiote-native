// `useId` outside React: one id per hook instance, the same one for as long as that instance lives
import { join } from 'node:path';
import '../slow-compile.fixture';
import { defineComponent, h } from '@vue/runtime-core';
import { describe, expect, it, vi } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const TAGGED_EFFECT = [
  "import { useEffect, useId } from 'react';",
  'export const seen: string[] = [];',
  'export function useTag(): void {',
  '  const tag = useId();',
  '  useEffect(() => {',
  '    seen.push(`on ${tag}`);',
  '    return () => {',
  '      seen.push(`off ${tag}`);',
  '    };',
  '  }, [tag]);',
  '}',
].join('\n');

// No other hook here, so `useId` alone has to make the body run once
const ID_ALONE = [
  "import { useId } from 'react';",
  'export function useTag(): string {',
  '  const tag = useId();',
  '  return tag;',
  '}',
].join('\n');

// A native root, the one kind of component the angular port renders
const IN_A_COMPONENT = {
  'NativeBox.ts': [
    "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
    "import type { ViewProps } from 'react-native';",
    'export interface NativeProps extends ViewProps {}',
    "export default codegenNativeComponent<NativeProps>('RNCBox');",
  ].join('\n'),
  'index.tsx': [
    "import { useId } from 'react';",
    "import NativeBox from './NativeBox';",
    'export function Tag() {',
    '  const tag = useId();',
    '  return <NativeBox nativeID={tag} />;',
    '}',
  ].join('\n'),
};

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
];

const ROOT_TAG = 9_963;

describe.each(TARGETS)('`useId` ported to %s', target => {
  it.each([
    ['beside an effect', TAGGED_EFFECT],
    ['as the only hook', ID_ALONE],
  ])('ports and typechecks %s', (title, source) => {
    const name = `use-id/${target}/${title.replaceAll(' ', '-')}`;
    const ported = portSource(name, { 'index.ts': source }, target);

    expect(statusOf(ported, 'useTag')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('ports and typechecks in a component of its own', () => {
    const name = `use-id/${target}/component`;
    const ported = portSource(name, IN_A_COMPONENT, target);

    expect(statusOf(ported, 'Tag')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

describe('a ported hook with an id', () => {
  it('gives two components their own id and releases each under the same one', async () => {
    const ported = portSource('use-id-vue-pair', { 'index.ts': TAGGED_EFFECT });
    const port: { seen: string[]; useTag: () => void } = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const Tagged = defineComponent({
      setup() {
        port.useTag();
        return () => h('view');
      },
    });
    const Pair = defineComponent({
      setup: () => () => [h(Tagged), h(Tagged)],
    });
    installRecordingFabric();

    mount(ROOT_TAG, Pair);
    await vi.waitFor(() => expect(port.seen).toHaveLength(2));
    unmount(ROOT_TAG);
    await vi.waitFor(() => expect(port.seen).toHaveLength(4));

    const idsAfter = (prefix: string): string[] =>
      port.seen
        .filter(line => line.startsWith(prefix))
        .map(line => line.slice(prefix.length))
        .sort();
    expect(new Set(idsAfter('on ')).size).toBe(2);
    expect(idsAfter('off ')).toEqual(idsAfter('on '));
  });

  // Two ported packages each hold a copy of the helper, and their ids may name one native lock
  it('never repeats an id, even across two copies of the copied helper', async () => {
    const first = await import('@symbiote-native/engine/port-runtime');
    vi.resetModules();
    const second = await import('@symbiote-native/engine/port-runtime');

    const ids = [
      first.createId(),
      first.createId(),
      second.createId(),
      second.createId(),
    ];

    expect(new Set(ids).size).toBe(ids.length);
  });
});
