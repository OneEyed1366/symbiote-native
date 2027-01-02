import { defineComponent, h, nextTick } from '@vue/runtime-core';
import { hostInstance, mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import { NativeView } from '@symbiote-native/vue/port-runtime';

it('forwards attributes, children, and the real host ref to a dynamic native view', async () => {
  const seen: unknown[] = [];
  const root = 90_979;
  const host = defineComponent({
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
  });
  const fabric = installRecordingFabric();
  mount(root, host);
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
