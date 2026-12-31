import { defineComponent, h, nextTick, shallowRef } from '@vue/runtime-core';
import { expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { getNativeTag, isSymbioteNode } from '@symbiote-native/engine';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const host = installRecordingFabric();

for (const target of [PORT_TARGET.vueSfc, PORT_TARGET.vueTsx]) {
  it.each(['RNViewShot', 'Other'])(
    'resolves %s capture targets in ' + target,
    async module => {
      const result = portSource(
        `shot-${module}/${target}`,
        {
          [`${module}.ts`]:
            'export default { captureRef: (tag: number | null) => tag };',
          'index.tsx': `
          import React from 'react';
          import { View, findNodeHandle } from 'react-native';
          import RNViewShot from './${module}';
          export function captureRef(viewHandle: React.Component | number | null) {
            if (typeof viewHandle === 'number') return viewHandle;
            const node = findNodeHandle(viewHandle as React.Component | null);
            return RNViewShot.captureRef(node);
          }
          export function ViewShotComponent() { return <View />; }
        `,
        },
        target,
      );
      const { ViewShotComponent, captureRef } = await import(
        /* @vite-ignore */ `${result.outDir}/${result.entryOut}`
      );
      host.reset();
      const ref = shallowRef<{ $el: unknown } | null>(null);
      const root = 987_632;
      mount(
        root,
        defineComponent({ render: () => h(ViewShotComponent, { ref }) }),
      );
      try {
        await nextTick();
        const node = ref.value?.$el;
        if (!isSymbioteNode(node)) throw new Error('Missing host node');
        const tag = getNativeTag(node);
        expect(tag).toBeTypeOf('number');
        expect(captureRef(ref.value)).toBe(
          module === 'RNViewShot' ? tag : null,
        );
        expect(captureRef(node)).toBe(tag);
        expect(captureRef(null)).toBeNull();
        expect(captureRef(42)).toBe(42);
      } finally {
        unmount(root);
      }
    },
  );
}
