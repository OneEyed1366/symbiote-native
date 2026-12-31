import { defineComponent, h, nextTick, shallowRef } from '@vue/runtime-core';
import { expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { getNativeTag, hostInstance } from '@symbiote-native/engine';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const source = `
import React, { forwardRef, useCallback, useRef } from 'react';
import { View } from 'react-native';
export type Shot = React.ComponentRef<typeof View> & { capture: () => string };
export const calls: string[] = [];
export const Camera = forwardRef<Shot, {}>(function Camera({}, ref) {
  const root = useRef<React.ComponentRef<typeof View> | null>(null);
  const capture = useCallback(() => root.current ? 'image' : 'gone', []);
  const setRoot = useCallback((node: React.ComponentRef<typeof View> | null) => {
    root.current = node;
    calls.push(node ? 'mounted' : 'cleared');
    if (node) (node as Shot).capture = capture;
    if (typeof ref === 'function') {
      ref(node as Shot | null);
    } else if (ref) {
      ref.current = node as Shot | null;
    }
  }, [capture, ref]);
  return <View ref={setRoot} />;
});`;

type ICamera = { $el: unknown; capture: () => string };
installRecordingFabric();

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'exposes the method attached to the committed root and clears both refs in %s',
  async target => {
    const result = portSource(
      `forward-callback/${target}`,
      { 'index.tsx': source },
      target,
    );
    expect(statusOf(result, 'Camera')).toBe('ported');
    const { Camera, calls } = await import(
      /* @vite-ignore */ `${result.outDir}/${result.entryOut}`
    );
    const ref = shallowRef<ICamera | null>(null);
    const root = 90_760;
    mount(root, defineComponent({ render: () => h(Camera, { ref }) }));
    const capture = ref.value?.capture;
    try {
      await nextTick();
      const host = hostInstance(ref.value?.$el);
      expect(host && getNativeTag(host)).toEqual(expect.any(Number));
      expect(calls).toEqual(['mounted']);
      expect(capture?.()).toBe('image');
      expect(host).toHaveProperty('capture', capture);
    } finally {
      unmount(root);
    }
    expect(ref.value).toBeNull();
    expect(calls).toEqual(['mounted', 'cleared']);
    expect(capture?.()).toBe('gone');
    expect(typecheckPort(result.outDir, target)).toEqual([]);
  },
);
