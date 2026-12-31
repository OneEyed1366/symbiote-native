import '@angular/compiler';
import '../../slow-compile.fixture';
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
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const source = `
  import React, { forwardRef, useCallback, useRef } from 'react';
  import { View } from 'react-native';
  type ShotRef = React.ComponentRef<typeof View> & { capture(): React.ComponentRef<typeof View> | null };
  export const Shot = forwardRef<ShotRef, { testID: string }>(function Shot({ testID }, ref) {
    const root = useRef<React.ComponentRef<typeof View> | null>(null);
    const capture = useCallback(() => root.current, []);
    const setRootRef = useCallback((node: React.ComponentRef<typeof View> | null): void => {
      root.current = node;
      if (node) (node as ShotRef).capture = capture;
      if (typeof ref === 'function') ref(node as ShotRef | null);
      else if (ref) ref.current = node as ShotRef | null;
    }, [capture, ref]);
    return <View ref={setRootRef} testID={testID} />;
  });
`;

it('shares the callback method with the committed host and releases it on destroy', async () => {
  const port = portSource(
    'angular-callback-forwarding',
    { 'index.tsx': source },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Shot')).toBe('ported');
  const dir = `${port.outDir}-aot`;
  buildAngularPort(port.outDir, ['index.ts'], dir);
  const { Shot } = await import(/* @vite-ignore */ `${dir}/index.js`);
  let shot: { capture(): unknown } | undefined;
  @Component({
    selector: 'shot-parent',
    standalone: true,
    imports: [Shot],
    template: '<Shot testID="shot" />',
  })
  class Parent {
    @ViewChild(Shot) set child(value: typeof shot) {
      shot = value;
    }
  }
  registerComposedComponent('shot-parent');
  const live = createLiveTree(installRecordingFabric());
  const root = 90_829;
  try {
    mount(root, Parent);
    await new Promise(resolve => setTimeout(resolve, 0));
    const host = live.findLive(
      live.appRoot(),
      node => node.props.testID === 'shot',
    )?.handle;
    expect(shot?.capture()).toBe(host);
    if (!host || !('capture' in host) || typeof host.capture !== 'function')
      throw new Error('The committed host has no capture method');
    expect(host.capture()).toBe(host);
  } finally {
    unmount(root);
  }
  expect(shot?.capture()).toBeNull();
});
