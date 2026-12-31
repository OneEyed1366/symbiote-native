import { join } from 'node:path';
import type { Component } from 'solid-js';
import { expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/solid';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { LAZY_PAGES } from '../port/lazy-pages.fixture';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const fabric = installRecordingFabric();

it('mounts only neighbours of the initial page and a distant selection through a clone helper', async () => {
  const port = portSource(
    'solid-page-neighbours',
    {
      'pages.tsx': `
      import { Children, isValidElement, useState, type ReactNode } from 'react';
      import { View } from 'react-native';
      const pageKey = (child: ReactNode) => String(isValidElement(child) ? child.key : undefined);
      export function usePages({ children, lazy }: { children: ReactNode; lazy: boolean }) {
        const [current, select] = useState(0);
        const pages = Children.toArray(children);
        const keys = pages.map(pageKey);
        return {
          jump: () => select(19),
          visible: lazy ? pages.map((page, i) => i < 2 || Math.abs(i - current) < 2
            ? page : <View key={keys[i]} testID="placeholder" />) : children,
        };
      }`,
      'wrap.tsx': `
      import React, { Children, type ReactNode } from 'react';
      import { View } from 'react-native';
      export const wrap = (children?: ReactNode) => Children.map(children, (child: ReactNode) => {
        if (!React.isValidElement<{ style?: object }>(child)) return null;
        return <View>{React.cloneElement(child, { style: { opacity: 0.8 } })}</View>;
      });`,
      'Pager.tsx': `
      import type { ReactNode } from 'react';
      import { View } from 'react-native';
      import { usePages } from './pages';
      import { wrap } from './wrap';
      export function Pager({ children, lazy }: { children: ReactNode; lazy: boolean }) {
        const { visible, jump } = usePages({ children, lazy });
        return <View testID="pager" onLayout={jump}>{wrap(visible)}</View>;
      }`,
      'barrel.ts': "import { Pager } from './Pager'; export default Pager;",
      'index.tsx': `
      import { View } from 'react-native';
      import Pager from './barrel';
      export function App() {
        return <Pager lazy>{Array.from({length: 20}, (_, i) => <View key={i} testID={String(i)} />)}</Pager>;
      }
      export function Eager() {
        return <Pager lazy={false}><View testID="1" /><View testID="2" /></Pager>;
      }`,
    },
    PORT_TARGET.solid,
  );
  expect(statusOf(port, 'usePages')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
  const { App, Eager }: { App: Component; Eager: Component } = await import(
    /* @vite-ignore */ join(port.outDir, 'index.tsx')
  );
  fabric.reset();
  const root = 90_818;
  const ids = () =>
    fabric
      .findAll(node => /^\d+$/.test(String(node.props.testID)))
      .map(node => node.props.testID);
  try {
    mount(root, App);
    await tick();
    expect(ids()).toEqual(['0', '1']);
    const pager = fabric.find(node => node.props.testID === 'pager');
    fabric.fireEvent(Object(pager?.instanceHandle), 'topLayout', {});
    await tick();
    expect(ids()).toEqual(['0', '1', '18', '19']);
    fabric.fireEvent(Object(pager?.instanceHandle), 'topLayout', {});
    await tick();
    expect(ids()).toEqual(['0', '1', '18', '19']);
  } finally {
    unmount(root);
  }
  fabric.reset();
  try {
    mount(root, Eager);
    await tick();
    expect(ids()).toEqual(['1', '2']);
  } finally {
    unmount(root);
  }
});

it('mounts a keyed page upon selection and keeps the previously mounted page', async () => {
  const target = PORT_TARGET.solid;
  const ported = portSource('solid-lazy-pages', LAZY_PAGES, target);
  expect(statusOf(ported, 'usePages')).toBe('ported');
  expect(typecheckPort(ported.outDir, target)).toEqual([]);
  const { App }: { App: Component } = await import(
    /* @vite-ignore */ join(ported.outDir, 'index.tsx')
  );
  fabric.reset();
  const live = createLiveTree(fabric);
  const rootTag = 90_817;
  const find = (testID: string) =>
    live.findLive(live.appRoot(), node => node.props.testID === testID);
  try {
    mount(rootTag, App);
    await tick();
    const first = find('first');
    expect(first?.payload.opacity).toBe(0.5);
    expect(find('placeholder')?.props.testID).toBe('placeholder');
    expect(fabric.find(node => node.props.testID === 'second')).toBeUndefined();

    fabric.fireEvent(Object(find('pager')?.instanceHandle), 'topLayout', {});
    await tick();
    expect(find('placeholder')).toBeUndefined();
    expect(find('second')?.payload.opacity).toBe(0.5);
    expect(find('first')?.handle).toBe(first?.handle);
  } finally {
    unmount(rootTag);
  }
});
