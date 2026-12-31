import { h, nextTick, ref } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';
import { readFileSync, rmSync } from 'node:fs';
import { compile } from 'svelte/compiler';
import { expect, it, onTestFinished, vi } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import '../../slow-compile.fixture';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const ROOT_TAG = 90_972;
const fabric = installRecordingFabric();

function portBranches(
  target: typeof PORT_TARGET.vueSfc | typeof PORT_TARGET.svelte,
) {
  const { outDir } = portSource(
    `conditional-${randomUUID()}`,
    {
      'index.tsx': `
        import { View } from 'react-native';
        type Props = { name: string; usesRelations: () => boolean };
        const StatefulPressable = ({ name }: Props) => <View testID={'state-' + name} />;
        const PressableWithTouchable = ({ name }: Props) => <View testID={'touch-' + name} />;
        export function Pressable(props: Props) {
          return props.usesRelations()
            ? <StatefulPressable {...props} />
            : <PressableWithTouchable {...props} />;
        }
      `,
    },
    target,
  );
  onTestFinished(() => rmSync(dirname(outDir), { recursive: true }));
  return outDir;
}

it('evaluates the choice once and forwards current props when switching branches', async () => {
  const outDir = portBranches(PORT_TARGET.vueSfc);
  const port: { Pressable: Component } = await import(
    /* @vite-ignore */ join(outDir, 'index.ts')
  );
  const name = ref('a');
  const usesRelations = vi.fn(() => name.value === 'b');
  fabric.reset();
  onTestFinished(() => unmount(ROOT_TAG));
  mount(ROOT_TAG, () =>
    h('view', { testID: 'root' }, [
      h(port.Pressable, { name: name.value, usesRelations }),
    ]),
  );
  await nextTick();
  const root = fabric.find(node => node.props.testID === 'root');
  expect(root).toBeDefined();
  const shown = (id: string) => {
    const children = root ? fabric.childrenOf(root.handle) : [];
    return fabric.find(
      node => node.props.testID === id && children.includes(node.handle),
    );
  };
  const first = shown('touch-a');
  expect(first).toBeDefined();
  expect(usesRelations).toHaveBeenCalledTimes(1);
  name.value = 'b';
  await nextTick();
  expect(shown('touch-a')).toBeUndefined();
  expect(shown('state-b')).toBeDefined();
  expect(usesRelations).toHaveBeenCalledTimes(2);
  name.value = 'a';
  await nextTick();
  expect(shown('state-b')).toBeUndefined();
  expect(shown('touch-a')).toBeDefined();
  expect(shown('touch-a')?.instanceHandle).not.toBe(first?.instanceHandle);
  expect(usesRelations).toHaveBeenCalledTimes(3);
});

it('compiles both branches in the Svelte template', () => {
  const outDir = portBranches(PORT_TARGET.svelte);
  const source = readFileSync(join(outDir, 'Pressable.svelte'), 'utf8');
  expect(compile(source, {}).js.code).toBeTruthy();
});
