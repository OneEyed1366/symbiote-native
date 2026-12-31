import { join } from 'node:path';
import {
  defineComponent,
  h,
  nextTick,
  ref,
  type Component,
} from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const files = {
  'index.ts': `export { default as makeLabel } from './handlers/LabelHandler';`,
  'handlers/LabelHandler.ts': `
    import createHandler from './createHandler';
    export default function makeLabel(name: string, log: (value: string) => void) {
      return createHandler<{ value: string }>(name, log);
    }
  `,
  'handlers/createHandler.tsx': `
    import * as React from 'react';
    import { Text } from 'react-native';
    export default function createHandler<T extends { value: string }>(name: string, log: (value: string) => void): React.ComponentType<T> {
      class Label extends React.Component<T> {
        static displayName = name;
        private latest: React.MutableRefObject<string | null> = React.createRef();
        override componentDidMount() { log('mount ' + this.latest.current); }
        override componentDidUpdate() { log('update ' + this.latest.current); }
        override componentWillUnmount() { log('drop ' + this.latest.current); }
        override render() {
          this.latest.current = name + this.props.value;
          return <Text>{this.latest.current}</Text>;
        }
      }
      return Label;
    }
  `,
};

it.each([
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
])('exports a factory returning a local class in %s', target => {
  const port = portSource(`class-factory-${target}`, files, target);
  expect(statusOf(port, 'createHandler')).toBe('ported');
  expect(statusOf(port, 'makeLabel')).toBe('ported');
});

const childrenFactoryFiles = {
  'index.ts': `export { default as createWrapper } from './createWrapper';`,
  'DebugOverlay.tsx': `
    import * as React from 'react';
    import { View } from 'react-native';
    export function DebugOverlay(_props: { color: string }) {
      return <View />;
    }
  `,
  'createWrapper.tsx': `
    import * as React from 'react';
    import { DebugOverlay } from './DebugOverlay';
    export default function createWrapper<T extends { children?: React.ReactNode }>(
      name: string,
    ): React.ComponentType<T> {
      class Wrapper extends React.Component<T> {
        static displayName = name;
        private latest: React.MutableRefObject<unknown> = React.createRef();
        override render() {
          const child = React.Children.only(this.props.children) as React.ReactElement<any>;
          const grandChildren = React.Children.toArray(child.props.children);
          grandChildren.push(<DebugOverlay key="debug" color="green" />);
          this.latest.current = grandChildren.length;
          return React.cloneElement(child, { collapsable: false }, grandChildren);
        }
      }
      return Wrapper;
    }
  `,
};

it.each([
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
])(
  'lowers React.Children.only, toArray, and cloneElement inside a class factory in %s',
  target => {
    const port = portSource(
      `class-factory-children-${target}`,
      childrenFactoryFiles,
      target,
    );
    expect(statusOf(port, 'createWrapper')).toBe('ported');
  },
);

it('retains the factory closure and ref across updates through unmount', async () => {
  const port = portSource('class-factory-live', files);
  const { makeLabel } = await import(
    /* @vite-ignore */ join(port.outDir, port.entryOut)
  );
  const events: string[] = [];
  const Label: Component = makeLabel('test-', (value: string) =>
    events.push(value),
  );
  const value = ref('one');
  const live = createLiveTree(installRecordingFabric());
  const root = 90_897;
  mount(
    root,
    defineComponent({ setup: () => () => h(Label, { value: value.value }) }),
  );
  try {
    await nextTick();
    expect(live.texts(live.appRoot())).toEqual(['test-one']);
    value.value = 'two';
    await nextTick();
    expect(live.texts(live.appRoot())).toEqual(['test-two']);
  } finally {
    unmount(root);
  }
  expect(events).toEqual([
    'mount test-one',
    'update test-two',
    'drop test-two',
  ]);
});
