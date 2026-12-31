import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const fabric = installRecordingFabric();
const parentFile = fileURLToPath(
  new URL('./fixtures/opaque-kept-parent.svelte', import.meta.url),
);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

it('clones an opaque child on its existing host and follows replacement', async () => {
  const ported = portSource(
    'svelte-opaque-kept',
    {
      'Base.tsx': `
      import React from 'react';
      export class Base extends React.Component<{ onHost: (node: unknown) => void; children?: React.ReactNode }> {
        render() { return null; }
      }
    `,
      'index.tsx': `
      import React from 'react';
      import { Base } from './Base';
      export class Wrap extends Base {
        private host: unknown = null;
        private capture = (node: unknown) => { this.host = node; this.props.onHost(node); };
        getHostInstance() { return this.host; }
        render() {
          const child = React.Children.only(this.props.children);
          return React.cloneElement(child, { collapsable: false, ref: this.capture });
        }
      }
    `,
    },
    PORT_TARGET.svelte,
  );
  const { Wrap } = await import(
    /* @vite-ignore */ join(ported.outDir, 'index.ts')
  );
  const { default: Parent } = await import(/* @vite-ignore */ parentFile);
  const hosts: unknown[] = [];
  const children: unknown[] = [];
  let change: (value: number) => void = () => {};
  try {
    mount(93_450, Parent, {
      Target: Wrap,
      onHost: (node: unknown) => hosts.push(node),
      onChild: (node: unknown) => children.push(node),
      register: (next: (value: number) => void) => {
        change = next;
      },
    });
    await tick();
    const first = fabric.find(node => node.props.testID === 'opaque-1');
    expect(first?.props.collapsable).toBe(false);
    expect(hosts.at(-1)).toBe(children.at(-1));
    expect(hosts.at(-1)).toBe(first?.handle);
    change(2);
    await tick();
    const second = fabric.find(node => node.props.testID === 'opaque-2');
    expect(second?.props.collapsable).toBe(false);
    expect(hosts.at(-1)).toBe(children.at(-1));
    expect(hosts.at(-1)).toBe(second?.handle);
  } finally {
    unmount(93_450);
  }
  expect(hosts.at(-1)).toBeNull();
  expect(children.at(-1)).toBeNull();
});

it('clears opaque overrides and child ref when child count drops to zero or grows past one', async () => {
  const ported = portSource(
    'svelte-opaque-kept-lifecycle',
    {
      'Base.tsx': `
      import React from 'react';
      export class Base extends React.Component<{ onHost: (node: unknown) => void; children?: React.ReactNode }> {
        render() { return null; }
      }
    `,
      'index.tsx': `
      import React from 'react';
      import { Base } from './Base';
      export class Wrap extends Base {
        private host: unknown = null;
        private capture = (node: unknown) => { this.host = node; this.props.onHost(node); };
        getHostInstance() { return this.host; }
        render() {
          try {
            const child = React.Children.only(this.props.children);
            return React.cloneElement(child, { collapsable: false, ref: this.capture });
          } catch {
            return null;
          }
        }
      }
    `,
    },
    PORT_TARGET.svelte,
  );
  const { Wrap } = await import(
    /* @vite-ignore */ join(ported.outDir, 'index.ts')
  );
  const fixturePath = fileURLToPath(
    new URL('./fixtures/opaque-kept-lifecycle.svelte', import.meta.url),
  );
  const { default: Parent } = await import(/* @vite-ignore */ fixturePath);
  const hosts: unknown[] = [];
  let change: (mode: number) => void = () => {};
  let rootHandle: object | undefined;
  const liveViews = () => {
    if (!rootHandle) throw new Error('Missing root handle');
    const handles = fabric.subtreesOf([rootHandle]);
    return fabric.findAll(
      node => node.viewName === 'RCTView' && handles.includes(node.handle),
    );
  };
  try {
    mount(93_451, Parent, {
      Target: Wrap,
      onHost: (node: unknown) => hosts.push(node),
      register: (next: (mode: number) => void) => {
        change = next;
      },
    });
    await tick();
    const keepA = fabric.find(node => node.props.testID === 'keep-a');
    expect(keepA?.props.collapsable).toBe(false);
    expect(hosts.at(-1)).toBe(keepA?.handle);
    rootHandle = keepA?.handle;
    while (fabric.parentOf(rootHandle) !== undefined) {
      rootHandle = fabric.parentOf(rootHandle);
    }
    // Surface root, mount container and child: no node per anchor or override
    expect(liveViews()).toHaveLength(3);

    change(0);
    await tick();
    expect(hosts.at(-1)).toBeNull();
    expect(liveViews()).toHaveLength(2);

    change(1);
    await tick();
    const keepA2 = liveViews().find(node => node.props.testID === 'keep-a');
    expect(keepA2?.props.collapsable).toBe(false);
    expect(hosts.at(-1)).toBe(keepA2?.handle);
    expect(liveViews()).toHaveLength(3);

    change(2);
    await tick();
    expect(hosts.at(-1)).toBeNull();
    expect(keepA?.props.collapsable).not.toBe(false);
    expect(liveViews()).toHaveLength(4);
  } finally {
    unmount(93_451);
  }
  expect(hosts.at(-1)).toBeNull();
});

it('recognizes a Symbiote host node in ported hostInstance helpers', async () => {
  const ported = portSource(
    'svelte-host-instance-check',
    {
      'index.ts': `
      export { isHostInstance } from './hostInstance';
    `,
      'hostInstance.ts': `
      export function isHostInstance(instance: unknown) {
        return (instance as { __internalInstanceHandle?: unknown } | null | undefined)?.__internalInstanceHandle !== undefined;
      }
    `,
    },
    PORT_TARGET.svelte,
  );
  const loaded = await import(
    /* @vite-ignore */ join(ported.outDir, 'index.ts')
  );
  const { createElement } = await import('@symbiote-native/engine');
  expect(loaded.isHostInstance(createElement('RCTView', false, 'view'))).toBe(
    true,
  );
  expect(loaded.isHostInstance({})).toBe(false);
});
