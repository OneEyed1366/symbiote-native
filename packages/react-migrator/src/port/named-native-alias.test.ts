import { h, nextTick, ref, shallowRef } from '@vue/runtime-core';
import type {
  Component,
  ComponentPublicInstance,
  VNode,
} from '@vue/runtime-core';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import { createFileReader } from '../source-graph';
import { castNativeRef } from './cast-native-ref.fixture';
import { nativeSpecOf } from './native-views';
import { portSource, statusOf } from './rules-harness';

vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: (viewName: string) => viewName,
}));

const files = castNativeRef();
files['Button.ts'] = [
  "import type { HostComponent, ViewProps } from 'react-native';",
  "import Host from './NativeButton';",
  'export const ButtonComponent = Host as HostComponent<ViewProps>;',
  'export const Other = () => null;',
  'export default ButtonComponent;',
].join('\n');
files['index.tsx'] = files['index.tsx'].replace(
  "import NativeButton from './NativeButton';",
  "import { ButtonComponent as NativeButton } from './Button';",
);

it('follows only the requested constant through its cast to the original spec', () => {
  const port = portSource('named-native-alias/spec', {
    ...files,
    'probe.ts':
      "import { ButtonComponent as NativeButton, Other } from './Button';",
  });
  const input = join(port.outDir, '../in');
  const probe = join(input, 'probe.ts');
  const read = createFileReader();
  expect(nativeSpecOf(probe, 'Other', read)).toBeNull();
  expect(nativeSpecOf(probe, 'NativeButton', read)).toEqual({
    viewName: 'RNGestureHandlerButton',
    specFile: join(input, 'NativeButton.ts'),
    propsType: 'NativeProps',
  });
});

it('resolves only the default view of a required native module', () => {
  const port = portSource('named-native-alias/required', {
    ...files,
    'bindings.native.ts': `
      const Module = require('./NativeButton');
      export const Button = Module.default;
      export const Commands = Module.Commands;
    `,
    'probe.ts': "import { Button, Commands } from './bindings';",
  });
  const probe = join(port.outDir, '../in/probe.ts');
  const read = createFileReader();
  expect(nativeSpecOf(probe, 'Commands', read)).toBeNull();
  expect(nativeSpecOf(probe, 'Button', read)?.viewName).toBe(
    'RNGestureHandlerButton',
  );
});

it('resolves inline require().default and rejects shadowed, dynamic, or non-default requires', () => {
  const port = portSource('named-native-alias/inline-require', {
    ...files,
    'bindings.native.ts': `
      export const Inline = require('./NativeButton').default;
      export const Commands = require('./NativeButton').Commands;
      const specPath = './NativeButton';
      export const Dynamic = require(specPath).default;
    `,
    'shadowed.native.ts': `
      const require = (id: string) => ({ default: id });
      export const Shadowed = require('./NativeButton').default;
    `,
    'probe.ts': `
      import { Inline, Commands, Dynamic } from './bindings';
      import { Shadowed } from './shadowed';
    `,
  });
  const probe = join(port.outDir, '../in/probe.ts');
  const read = createFileReader();
  expect(nativeSpecOf(probe, 'Inline', read)?.viewName).toBe(
    'RNGestureHandlerButton',
  );
  expect(nativeSpecOf(probe, 'Commands', read)).toBeNull();
  expect(nativeSpecOf(probe, 'Dynamic', read)).toBeNull();
  expect(nativeSpecOf(probe, 'Shadowed', read)).toBeNull();
});

it('follows a renamed default view through a barrel but skips type-only exports', () => {
  const port = portSource('named-native-alias/barrel', {
    ...files,
    'barrel.ts': `export { default as Button, Other } from './Button';
      export type { default as OnlyType } from './Button';`,
    'probe.ts': `import { Button, Other, type OnlyType } from './barrel';`,
  });
  const probe = join(port.outDir, '../in/probe.ts');
  const read = createFileReader();
  expect(nativeSpecOf(probe, 'Other', read)).toBeNull();
  expect(nativeSpecOf(probe, 'OnlyType', read)).toBeNull();
  expect(nativeSpecOf(probe, 'Button', read)?.viewName).toBe(
    'RNGestureHandlerButton',
  );
});

it('stops at a cycle of named aliases', () => {
  const port = portSource('named-native-alias/cycle', {
    'index.ts': "import { A } from './a'; export { A };",
    'a.ts': "import { B } from './b'; export const A = B;",
    'b.ts': "import { A } from './a'; export const B = A;",
  });
  const entry = join(port.outDir, '../in/index.ts');
  expect(nativeSpecOf(entry, 'A', createFileReader())).toBeNull();
});

it('keeps the nested button and its forwarded ref across prop updates', async () => {
  const port = portSource('named-native-alias/ref', files);
  expect(statusOf(port, 'Pressable')).toBe('ported');
  const { Pressable }: { Pressable: Component } = await import(
    /* @vite-ignore */ join(port.outDir, 'index.ts')
  );
  const live = createLiveTree(installRecordingFabric());
  const instance = shallowRef<ComponentPublicInstance | null>(null);
  const label = ref('before');
  const button = () =>
    live.findAllLive(
      live.appRoot(),
      node => node.viewName === 'RNGestureHandlerButton',
    );
  const root = 90_849;
  mount(root, {
    render: (): VNode => h(Pressable, { ref: instance, label: label.value }),
  });
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    const first = instance.value;
    expect(first).not.toBeNull();
    expect(button()).toHaveLength(1);
    const handle = button()[0].instanceHandle;
    label.value = 'after';
    await nextTick();
    expect(button()[0].props.label).toBe('after');
    expect(button()[0].instanceHandle).toBe(handle);
    expect(instance.value).toBe(first);
  } finally {
    unmount(root);
  }
  expect(instance.value).toBeNull();
});
