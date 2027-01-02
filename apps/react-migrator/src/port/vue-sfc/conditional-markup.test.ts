import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import { h, nextTick, ref, type Component } from '@vue/runtime-core';
import { expect, it, onTestFinished } from 'vitest';
import { portSource, statusOf } from '../rules-harness';

const host = installRecordingFabric();
const root = 90_685;
const implementation = (name: string) => `
  import { View } from 'react-native';
  import type { PressableProps } from './types';
  export default function ${name}({ testID, block }: PressableProps) {
    return <View testID={testID} accessibilityLabel="${name}" accessibilityHint={block} />;
  }
`;

it('forwards both declared relations and remaining attrs to the selected import', async () => {
  const port = portSource(`vue-conditional-markup-${randomUUID()}`, {
    'types.ts': `export type PressableProps = {
      testID: string; simultaneousWith?: string; requireToFail?: string; block?: string;
    };`,
    'StatefulPressable.tsx': implementation('StatefulPressable'),
    'PressableWithTouchable.tsx': implementation('PressableWithTouchable'),
    'index.tsx': `
      import type { PressableProps } from './types';
      import StatefulPressable from './StatefulPressable';
      import PressableWithTouchable from './PressableWithTouchable';
      const Pressable = (props: PressableProps) => {
        const usesRelations = props.simultaneousWith != null || props.requireToFail != null || props.block != null;
        return usesRelations ? <StatefulPressable {...props} /> : <PressableWithTouchable {...props} />;
      };
      export default Pressable;
    `,
  });
  onTestFinished(() => rmSync(dirname(port.outDir), { recursive: true }));
  expect(statusOf(port, 'Pressable')).toBe('ported');
  const { default: Pressable }: { default: Component } = await import(
    /* @vite-ignore */ join(port.outDir, 'Pressable.vue')
  );
  const block = ref<string>();
  const testID = ref('first');
  const current = () =>
    host.find(
      node => node.parent !== undefined && node.props.testID === testID.value,
    );
  try {
    mount(root, () =>
      h(Pressable, { block: block.value, testID: testID.value }),
    );
    await nextTick();
    expect(current()?.props.accessibilityLabel).toBe('PressableWithTouchable');
    block.value = 'pan';
    testID.value = 'second';
    await nextTick();
    expect(current()?.props).toMatchObject({
      accessibilityLabel: 'StatefulPressable',
      accessibilityHint: 'pan',
    });
    block.value = undefined;
    await nextTick();
    expect(current()?.props.accessibilityLabel).toBe('PressableWithTouchable');
  } finally {
    unmount(root);
    host.reset();
  }
});
