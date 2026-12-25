import { defineComponent, h, nextTick } from '@vue/runtime-core';
import { expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const source = `
import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
export interface BoxProps { children?: React.ReactNode; title?: string }
export const calls: string[] = [];
function check(props: BoxProps) { calls.push(props.children ? 'slot' : 'empty'); }
export function Box(props: BoxProps) {
  const { children, title } = props;
  const ready = useRef<(() => void) | null>(null);
  const pending = useMemo(() => new Promise<void>(resolve => {
    calls.push('created');
    ready.current = resolve;
  }), []);
  const read = useCallback(() => pending.then(() => 'ok') as Promise<string>, []);
  useEffect(() => { check(props); }, []);
  const layout = () => {
    ready.current?.();
    read().then(value => calls.push(value));
  };
  return <View testID={title} onLayout={layout}>{children}</View>;
}`;
const host = installRecordingFabric();
for (const target of [PORT_TARGET.vueSfc, PORT_TARGET.vueTsx]) {
  const result = portSource(
    `vue-setup/${target}`,
    { 'index.tsx': source },
    target,
  );
  it(`keeps generic casts and slot data passed to helpers in ${target}`, () => {
    expect(typecheckPort(result.outDir, target)).toEqual([]);
  });
  it(`creates a memoized Promise before layout in ${target}`, async () => {
    const { Box, calls } = await import(
      /* @vite-ignore */ `${result.outDir}/${result.entryOut}`
    );
    host.reset();
    const root = 90_781;
    const render = () =>
      h(Box, { title: 'box' }, () => h('text', null, 'nested'));
    mount(root, defineComponent({ render }));
    try {
      await nextTick();
      expect(host.find(node => node.props.text === 'nested')).toBeDefined();
      expect(calls).toEqual(['created', 'slot']);
      const view = host.find(node => node.props.testID === 'box');
      host.fireEvent(Object(view?.instanceHandle), 'topLayout', {});
      await nextTick();
      await nextTick();
      expect(calls).toEqual(['created', 'slot', 'ok']);
    } finally {
      unmount(root);
    }
  });
  it(`leaves children empty without a default slot in ${target}`, async () => {
    const { Box, calls } = await import(
      /* @vite-ignore */ `${result.outDir}/${result.entryOut}`
    );
    host.reset();
    const root = 90_782;
    const start = calls.length;
    mount(root, defineComponent({ render: () => h(Box, { title: 'box' }) }));
    try {
      await nextTick();
      expect(calls.slice(start)).toEqual(['created', 'empty']);
    } finally {
      unmount(root);
    }
  });
}
