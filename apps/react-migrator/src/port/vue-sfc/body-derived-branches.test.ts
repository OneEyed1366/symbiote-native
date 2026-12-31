import { join } from 'node:path';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import {
  defineComponent,
  h,
  nextTick,
  ref,
  type Component,
} from '@vue/runtime-core';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const toolbar = `
  import React, { type ReactNode } from 'react';
  import { View } from 'react-native';
  export function Toolbar({ children, labels }: { children?: ReactNode; labels: { first: string; last: string } }) {
    let background: ReactNode = null;
    let done: ReactNode = null;
    if (children) {
      let selected: ReactNode = null;
      React.Children.forEach(children, child => {
        if (!React.isValidElement(child)) return;
        selected = child;
      });
      background = selected;
      done = null;
    } else {
      done = <View testID={labels.last} />;
      background = <View testID={labels.first} />;
    }
    return <View>{background}{done}</View>;
  }
`;

const host = installRecordingFabric();
const root = 90_684;

it('switches between slots and ordered defaults in vue-tsx', async () => {
  const port = portSource(
    `toolbar-branches/${PORT_TARGET.vueTsx}`,
    { 'index.tsx': toolbar },
    PORT_TARGET.vueTsx,
  );
  expect(statusOf(port, 'Toolbar')).toBe('ported');
  const { Toolbar }: { Toolbar: Component } = await import(
    /* @vite-ignore */ join(port.outDir, port.entryOut)
  );
  const reads: string[] = [];
  const labels = {
    get first() {
      reads.push('first');
      return 'bg';
    },
    get last() {
      reads.push('last');
      return 'done';
    },
  };
  const slot = ref('');
  const draws: string[] = [];
  const has = (id: string) =>
    host.find(node => node.parent !== undefined && node.props.testID === id);
  try {
    mount(
      root,
      defineComponent({
        render: () =>
          h(
            Toolbar,
            { labels },
            slot.value
              ? {
                  default: () => {
                    draws.push(slot.value);
                    return h('view', { testID: slot.value });
                  },
                }
              : {},
          ),
      }),
    );
    await nextTick();
    expect(reads).toEqual(['last', 'first']);
    expect(has('bg')).toBeDefined();
    expect(has('done')).toBeDefined();
    slot.value = 'custom';
    await nextTick();
    expect(has('custom')).toBeDefined();
    expect(has('done')).toBeUndefined();
    slot.value = 'changed';
    await nextTick();
    expect(has('changed')).toBeDefined();
    expect(draws).toEqual(['custom', 'changed']);
    expect(reads).toEqual(['last', 'first']);
    slot.value = '';
    await nextTick();
    expect(reads).toEqual(['last', 'first', 'last', 'first']);
    expect(has('bg')).toBeDefined();
  } finally {
    unmount(root);
    host.reset();
  }
});

const directBranch = `
  import { View } from 'react-native';
  export function Toolbar({ active }: { active: boolean }) {
    return active ? <View testID="active" /> : <View testID="idle" />;
  }
`;

it.each([
  ['direct', directBranch],
  ['partition', toolbar],
])('compiles accepted %s branches in vue-sfc', async (name, source) => {
  const port = portSource(
    `toolbar-${name}-${PORT_TARGET.vueSfc}`,
    { 'index.tsx': source },
    PORT_TARGET.vueSfc,
  );
  const status = statusOf(port, 'Toolbar');
  if (name === 'partition' && status !== 'ported') {
    expect(status).toBe('background is assigned in the body: no rule');
    return;
  }
  expect(status).toBe('ported');
  const { Toolbar }: { Toolbar: Component } = await import(
    /* @vite-ignore */ join(port.outDir, port.entryOut)
  );
  expect(Toolbar).toBeDefined();
});

it.each([
  ['external', 'selected = child;', 'labels.first = child.key;'],
  ['effect', 'done = null;', 'notify(); done = null;'],
  [
    'later',
    'return <View>',
    'if (labels.first) background = null; return <View>',
  ],
])(
  'refuses %s writes or effects outside the child partition',
  (name, before, after) => {
    const port = portSource(
      `toolbar-refusal-${name}/${PORT_TARGET.vueTsx}`,
      { 'index.tsx': toolbar.replace(before, after) },
      PORT_TARGET.vueTsx,
    );
    expect(statusOf(port, 'Toolbar')).toContain(
      'background is assigned in the body',
    );
  },
);
