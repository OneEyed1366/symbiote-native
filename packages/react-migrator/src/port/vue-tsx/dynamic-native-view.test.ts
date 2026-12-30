import { defineComponent, h, nextTick } from '@vue/runtime-core';
import { hostInstance, mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import { NativeView } from '../vue-sfc/native-view';

it('forwards attributes, children, and the real host ref to a dynamic native view', async () => {
  const fabric = installRecordingFabric();
  const seen: unknown[] = [];
  const root = 90_979;
  mount(
    root,
    defineComponent({
      render: () =>
        h(
          NativeView,
          {
            view: 'view',
            testID: 'dynamic-host',
            hostRef: (node: unknown) => seen.push(node),
          },
          { default: () => h('view', { testID: 'dynamic-child' }) },
        ),
    }),
  );
  try {
    await nextTick();
    expect(hostInstance(seen[0])).toBeDefined();
    expect(
      fabric.find(node => node.props.testID === 'dynamic-host'),
    ).toBeDefined();
    expect(
      fabric.find(node => node.props.testID === 'dynamic-child'),
    ).toBeDefined();
  } finally {
    unmount(root);
    fabric.reset();
  }
  expect(seen.at(-1)).toBeNull();
});
