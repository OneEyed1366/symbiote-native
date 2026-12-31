import '@angular/compiler';
import '../slow-compile.fixture';
import { Component, ViewChild } from '@angular/core';
import { expect, it } from 'vitest';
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
  import { forwardRef, useImperativeHandle, useRef } from 'react';
  import { View } from 'react-native';
  type IHandle = View & { native: View; mark: () => void };
  export type Box = IHandle;
  export const Box = forwardRef<IHandle | null, { testID: string }>(function Box({ testID }, ref) {
    const nativeRef = useRef<View>(null);
    useImperativeHandle(ref, () => {
      const node = nativeRef.current;
      if (!node) return null;
      return Object.assign(node, {
        native: node,
        mark: () => node.setNativeProps({ nativeID: 'marked' }),
      });
    }, []);
    return <View ref={nativeRef} testID={testID} />;
  });
`;

it('exposes the attached host node and invokes its computed handle', async () => {
  const target = PORT_TARGET.angular;
  const ported = portSource(
    'angular-mounted-handle',
    { 'index.tsx': source },
    target,
  );
  expect(statusOf(ported, 'Box')).toBe('ported');
  const output = `${ported.outDir}-aot`;
  buildAngularPort(ported.outDir, ['index.ts'], output);
  const { Box } = await import(/* @vite-ignore */ `${output}/index.js`);
  const fabric = installRecordingFabric();
  const live = createLiveTree(fabric);
  const rootTag = 90_828;
  let attached: { native: object; mark(): void } | undefined;
  @Component({
    selector: 'mounted-handle-parent',
    standalone: true,
    imports: [Box],
    template: '<Box testID="mounted-handle" />',
  })
  class Parent {
    @ViewChild(Box) set child(value: typeof attached) {
      attached = value;
    }
  }
  registerComposedComponent('mounted-handle-parent');
  try {
    mount(rootTag, Parent);
    await new Promise(resolve => setTimeout(resolve, 0));
    const find = () =>
      live.findLive(
        live.appRoot(),
        node => node.props.testID === 'mounted-handle',
      );
    const node = find();
    expect(attached?.native).toBe(node?.handle);
    attached?.mark();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(find()?.props.nativeID).toBe('marked');
  } finally {
    unmount(rootTag);
  }
});
