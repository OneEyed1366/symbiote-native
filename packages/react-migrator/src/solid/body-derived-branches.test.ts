import { join } from 'node:path';
import { createComponent, createSignal, type JSX } from 'solid-js';
import { mount, unmount } from '@symbiote-native/solid';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const source = `
  import React, { type ReactNode } from 'react';
  import { View } from 'react-native';
  export function Toolbar({ children }: { children?: ReactNode }) {
    let background: ReactNode = null;
    let done: ReactNode = null;
    if (children) {
      React.Children.forEach(children, child => {
        if (React.isValidElement(child)) background = child;
      });
    } else {
      background = <View testID="bg" />;
      done = <View testID="done" />;
    }
    return <View>{background}{done}</View>;
  }
  export function App({ label }: { label: string }) {
    return <Toolbar>{label ? <View testID={label} /> : null}</Toolbar>;
  }
`;

it('replaces defaults and removes stale toolbar children on Solid', async () => {
  const port = portSource(
    'solid-toolbar',
    { 'index.tsx': source },
    PORT_TARGET.solid,
  );
  expect(statusOf(port, 'Toolbar')).toBe('ported');
  const { App }: { App: (props: { label: string }) => JSX.Element } =
    await import(/* @vite-ignore */ join(port.outDir, port.entryOut));
  const host = installRecordingFabric();
  const tree = createLiveTree(host);
  const [label, update] = createSignal('');
  const root = 90_685;
  try {
    mount(root, () =>
      createComponent(App, {
        get label() {
          return label();
        },
      }),
    );
    for (const value of ['', 'custom', 'changed', '']) {
      update(value);
      await new Promise(resolve => setTimeout(resolve, 0));
      const visible = ['bg', 'done', 'custom', 'changed'].filter(id =>
        tree.findLive(tree.appRoot(), node => node.props.testID === id),
      );
      expect(visible).toEqual(value ? [value] : ['bg', 'done']);
    }
  } finally {
    unmount(root);
    host.reset();
  }
});

it('rejects non-element toolbar children without falling back to defaults on Solid', async () => {
  const port = portSource(
    'solid-toolbar-negative',
    { 'index.tsx': source },
    PORT_TARGET.solid,
  );
  const {
    Toolbar,
  }: { Toolbar: (props: { children?: JSX.Element }) => JSX.Element } =
    await import(/* @vite-ignore */ join(port.outDir, port.entryOut));
  const host = installRecordingFabric();
  const tree = createLiveTree(host);
  const root = 90_686;
  try {
    mount(root, () => createComponent(Toolbar, { children: 'plain' }));
    await new Promise(resolve => setTimeout(resolve, 0));
    const visible = ['bg', 'done', 'custom', 'changed'].filter(id =>
      tree.findLive(tree.appRoot(), node => node.props.testID === id),
    );
    expect(visible).toEqual([]);
  } finally {
    unmount(root);
    host.reset();
  }
});

it('selects children by component type and renders the selected child on Solid', async () => {
  const port = portSource(
    'solid-toolbar-component-type',
    {
      'index.tsx': `
      import React, { type ReactNode } from 'react';
      import { View } from 'react-native';
      function Selected({ label }: { label: string }) {
        return <View testID={label} />;
      }
      function Other() { return <View testID="other" />; }
      function Toolbar({ children }: { children?: ReactNode }) {
        let selected: ReactNode = null;
        let fallback: ReactNode = null;
        if (children) {
          React.Children.forEach(children, child => {
            if (!React.isValidElement(child)) return;
            if (child.type === Selected) selected = child;
          });
        } else {
          fallback = <View testID="fallback" />;
        }
        return <View>{selected}{fallback}</View>;
      }
      export function App({ label }: { label: string }) {
        return <Toolbar><Other /><Selected label={label} /></Toolbar>;
      }`,
    },
    PORT_TARGET.solid,
  );
  const { App }: { App: (props: { label: string }) => JSX.Element } =
    await import(/* @vite-ignore */ join(port.outDir, port.entryOut));
  const host = installRecordingFabric();
  const tree = createLiveTree(host);
  const [label, update] = createSignal('first');
  const root = 90_687;
  try {
    mount(root, () =>
      createComponent(App, {
        get label() {
          return label();
        },
      }),
    );
    for (const value of ['first', 'second']) {
      update(value);
      await new Promise(resolve => setTimeout(resolve, 0));
      const visible = ['first', 'second', 'other', 'fallback'].filter(id =>
        tree.findLive(tree.appRoot(), node => node.props.testID === id),
      );
      expect(visible).toEqual([value]);
    }
  } finally {
    unmount(root);
    host.reset();
  }
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});
