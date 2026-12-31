import '@angular/compiler';
import '../slow-compile.fixture';
import { Component } from '@angular/core';
import { expect, it, vi } from 'vitest';
import {
  mount,
  registerComposedComponent,
  SYMBIOTE_ELEMENTS,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../angular/aot-build';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const detector = `
  import React, { useEffect } from 'react';
  import { Wrap, AnimatedWrap } from './Wrap';
  interface Props {
    children?: React.ReactNode;
    gesture: { animated: boolean; config: Record<string, unknown> };
    touchAction?: string;
    userSelect?: string;
    observe: (node: unknown) => void;
  }
  function propagate(props: Props, gesture: Props['gesture']) {
    const keys: (keyof Props)[] = ['touchAction', 'userSelect'];
    for (const key of keys) {
      const value = props[key];
      if (value !== undefined) gesture.config[key] = value;
    }
  }
  export function Detector(props: Props) {
    const gesture = props.gesture;
    propagate(props, gesture);
    const handler = props.observe;
    useEffect(() => {}, [props]);
    if (gesture.animated) return <AnimatedWrap ref={handler}>{props.children}</AnimatedWrap>;
    else return <Wrap ref={handler}>{props.children}</Wrap>;
  }
`;
const wrap = `
  import React from 'react';
  import { View } from 'react-native';
  type Props = { children?: React.ReactNode };
  export const Wrap = ({ children }: Props) => <View testID="plain">{children}</View>;
  export const AnimatedWrap = ({ children }: Props) => <View testID="animated">{children}</View>;
`;

it('projects through the selected detector wrapper and hands its instance to the handler', async () => {
  const port = portSource(
    'angular-detector',
    { 'index.tsx': detector, 'Wrap.tsx': wrap },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Detector')).toBe('ported');
  const dir = `${port.outDir}-aot`;
  buildAngularPort(port.outDir, [port.entryOut], dir);
  const { Detector } = await import(/* @vite-ignore */ `${dir}/index.js`);
  const { Wrap } = await import(/* @vite-ignore */ `${dir}/Wrap.js`);
  const gesture = { animated: false, config: {} };
  const observe = vi.fn();
  @Component({
    selector: 'detector-parent',
    imports: [Detector, ...SYMBIOTE_ELEMENTS],
    template:
      '<Detector [gesture]="gesture" [observe]="observe" touchAction="auto"><view testID="child" /></Detector>',
  })
  class Parent {
    readonly gesture = gesture;
    readonly observe = observe;
  }
  registerComposedComponent('detector-parent');
  const live = createLiveTree(installRecordingFabric());
  mount(90_895, Parent);
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(gesture.config).toEqual({ touchAction: 'auto' });
    expect(observe.mock.calls).toEqual([[expect.any(Wrap)]]);
    const plain = live.findLive(
      live.appRoot(),
      node => node.props.testID === 'plain',
    );
    expect(plain?.children.map(node => node.props.testID)).toEqual(['child']);
  } finally {
    unmount(90_895);
  }
});

it.each([
  "'children'",
  "'touchAction']; keys.push('children'); const unused = ['userSelect'",
])('refuses an indexed read that could access children via %s', key => {
  const source = detector.replace("'touchAction', 'userSelect'", key);
  const port = portSource(
    'angular-detector-invalid',
    { 'index.tsx': source, 'Wrap.tsx': wrap },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Detector')).toBe(
    'children used outside the content of the view',
  );
});
