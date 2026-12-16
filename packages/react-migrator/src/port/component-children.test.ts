// A function component reads its children as data, as it does in React
import { h } from '@vue/runtime-core';
import type { Component, VNode } from '@vue/runtime-core';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import {
  CHILD_LABELS,
  CHILD_PRESENCE,
  ELEMENT_PROP,
} from './component-children.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const ROOT_TAG = 90_810;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const listProps = () =>
  live.findLive(live.appRoot(), node => node.props.testID === 'list')?.props;

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'child props in a %s component',
  target => {
    it('is ported and passes tsc', () => {
      const ported = portSource(
        `component-children-types/${target}`,
        CHILD_LABELS,
        target,
      );

      expect(statusOf(ported, 'List')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it.each(['destructured', 'rest'])(
      'reads %s children when the parent adds a child',
      async form => {
        const source =
          form === 'rest'
            ? {
                'index.tsx': CHILD_LABELS['index.tsx']
                  .replace(
                    '{ children }: { children?: React.ReactNode }',
                    '{ ...props }: { children?: React.ReactNode }',
                  )
                  .replace('(children);', '(props.children);')
                  .replace('[children]', '[props.children]'),
              }
            : CHILD_LABELS;
        const ported = portSource(
          `component-children/${form}/${target}`,
          source,
          target,
        );
        expect(typecheckPort(ported.outDir, target)).toEqual([]);
        const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
        const port: { App: Component } = await import(
          /* @vite-ignore */ join(ported.outDir, entry)
        );
        fabric.reset();

        mount(ROOT_TAG, { render: (): VNode => h(port.App) });
        await tick();
        const first = listProps()?.accessibilityLabel;
        const app = fabric.find(node => node.props.testID === 'app');
        fabric.fireEvent(Object(app?.instanceHandle), 'topLayout', {});
        await tick();
        const then = listProps()?.accessibilityLabel;
        unmount(ROOT_TAG);

        expect([first, then]).toEqual(['a', 'a,b']);
      },
    );
  },
);

describe.each([
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.svelte,
  PORT_TARGET.solid,
])('what a component script names, in a %s port', target => {
  it.each([
    ['a read of children', 'List', CHILD_PRESENCE],
    ['the type of an element prop', 'Slot', ELEMENT_PROP],
  ])('declares %s', (what, name, source) => {
    const ported = portSource(
      `component-presence/${target}/${name}`,
      source,
      target,
    );

    expect(statusOf(ported, name)).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});
