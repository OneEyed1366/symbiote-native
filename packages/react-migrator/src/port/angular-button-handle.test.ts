import '@angular/compiler';
import '../slow-compile.fixture';
import { Component, signal } from '@angular/core';
import { expect, it, vi } from 'vitest';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../angular/aot-build';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const source = `
  import type { Ref } from 'react';
  import { View } from 'react-native';
  type InnerProps = { innerRef?: Ref<View>; testID?: string };
  const InnerButton = ({ innerRef, testID }: InnerProps) => <View ref={innerRef} testID={testID} />;
  export const Button = ({ ref, ...props }: Omit<InnerProps, 'innerRef'> & { ref?: Ref<View> }) =>
    <InnerButton innerRef={ref} {...props} />;
`;

it('delivers the inner button handle and releases each ref on replacement or destruction', async () => {
  const port = portSource(
    'angular-button-handle',
    { 'index.tsx': source },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Button')).toBe('ported');
  const dir = `${port.outDir}-aot`;
  buildAngularPort(port.outDir, [port.entryOut], dir);
  const { Button } = await import(/* @vite-ignore */ `${dir}/index.js`);
  const box = { current: null };
  const ref = signal<unknown>(box);
  @Component({
    selector: 'button-handle-app',
    imports: [Button],
    template:
      '<Button [ref]="current()" testID="inner"></Button><Button></Button>',
  })
  class Parent {
    readonly current = ref;
  }
  registerComposedComponent('button-handle-app');
  const live = createLiveTree(installRecordingFabric());
  const root = 90_892;
  const settle = () => new Promise(resolve => setTimeout(resolve, 0));
  const callback = vi.fn();
  const cleanup = vi.fn();
  const releasing = vi.fn(() => cleanup);
  mount(root, Parent);
  try {
    await settle();
    const node = live.findLive(
      live.appRoot(),
      each => each.props.testID === 'inner',
    );
    expect(node?.handle).toBeDefined();
    expect(box.current).toBe(node?.handle);
    ref.set(callback);
    await settle();
    expect(box.current).toBeNull();
    expect(callback.mock.calls).toEqual([[node?.handle]]);
    ref.set(releasing);
    await settle();
    expect(callback.mock.calls).toEqual([[node?.handle], [null]]);
    expect(releasing.mock.calls).toEqual([[node?.handle]]);
    expect(cleanup).not.toHaveBeenCalled();
  } finally {
    unmount(root);
  }
  expect(cleanup).toHaveBeenCalledTimes(1);
  expect(releasing).toHaveBeenCalledTimes(1);
});

it('still refuses a missing ref, a host prop or a different binding', () => {
  const port = portSource(
    'angular-button-handle-refused',
    {
      'index.tsx': `${source}
      export const Lost = ({ ref }: { ref?: Ref<View> }) => <InnerButton />;
      export const Host = ({ ref }: { ref?: Ref<View> }) => <View innerRef={ref} />;
      export const Other = ({ ref, other }: { ref?: Ref<View>; other?: Ref<View> }) => <InnerButton innerRef={other} />;
    `,
    },
    PORT_TARGET.angular,
  );
  for (const name of ['Lost', 'Host', 'Other'])
    expect(statusOf(port, name)).toBe(
      'a forwarded ref the native view does not take',
    );
});
