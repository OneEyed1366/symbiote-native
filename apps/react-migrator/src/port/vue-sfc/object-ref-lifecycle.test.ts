import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('updates and clears object refs on repeatedly cloned component instances', async () => {
  const port = portSource(
    'vue-clone-object-ref-lifecycle',
    {
      'index.ts':
        "import { cloneElement } from 'react'; export const clone = cloneElement;",
    },
    PORT_TARGET.vueSfc,
  );
  const { clone } = await import(
    /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
  );
  const first: { current: unknown } = { current: null };
  const second: { current: unknown } = { current: null };
  const selected = ref(false);
  const child = defineComponent({
    setup(_, { expose }) {
      expose({ handlerTag: 42 });
      return () => h('view');
    },
  });
  const root = 91_846;
  installRecordingFabric();
  mount(
    root,
    defineComponent({
      setup() {
        return () => {
          const element = h(child);
          const withRef = clone(element, {
            ref: selected.value ? second : first,
          });
          return clone(withRef);
        };
      },
    }),
  );
  try {
    await nextTick();
    expect(first.current).toMatchObject({ handlerTag: 42 });
    expect(second.current).toBeNull();
    selected.value = true;
    await nextTick();
    expect(first.current).toBeNull();
    expect(second.current).toMatchObject({ handlerTag: 42 });
  } finally {
    unmount(root);
  }
  expect(second.current).toBeNull();
});
