// Combined forwarded + local animated ref below a fragment root propagates identity and cleans up
import { h, nextTick, ref as vueRef, shallowRef } from '@vue/runtime-core';
import type {
  Component,
  ComponentPublicInstance,
  VNode,
} from '@vue/runtime-core';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { ISymbioteNode } from '@symbiote-native/engine';
import { mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_STATUS } from './ledger';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const animatedRefCalls: unknown[] = [];

vi.mock('react-native-reanimated', () => ({ useAnimatedRef: makeAnimatedRef }));
vi.mock('@symbiote-native/reanimated/vue', () => ({
  useAnimatedRef: makeAnimatedRef,
}));

function makeAnimatedRef() {
  const animatedRef = Object.assign(
    (node: unknown) => {
      animatedRefCalls.push(node);
      animatedRef.current = node;
    },
    { current: null as unknown },
  );
  return animatedRef;
}

const ROOT_TAG = 90_941;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

const USE_COMBINED_REF_SOURCE = [
  "import { useCallback } from 'react';",
  "import type { Ref, RefCallback } from 'react';",
  'const useCombinedRef = <T>(...refs: Ref<T>[]): RefCallback<T> => {',
  '  return useCallback((value: T | null) => {',
  '    for (const ref of refs) {',
  '      if (!ref) {',
  '        continue;',
  '      }',
  "      if (typeof ref === 'function') {",
  '        ref(value);',
  '      } else {',
  '        ref.current = value;',
  '      }',
  '    }',
  '  }, refs);',
  '};',
  'export default useCombinedRef;',
].join('\n');

const CHILD_SOURCE = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'export const InnerScroll = React.forwardRef<View, { testID?: string; children?: React.ReactNode }>(',
  '  ({ testID, children }, ref) => <View ref={ref} testID={testID}>{children}</View>,',
  ');',
].join('\n');

function combinedForwardSource(
  extraFiles: Record<string, string> = {},
): Record<string, string> {
  return {
    'useCombinedRef.ts': USE_COMBINED_REF_SOURCE,
    'InnerScroll.tsx': CHILD_SOURCE,
    'index.tsx': [
      "import * as React from 'react';",
      "import { View } from 'react-native';",
      "import { useAnimatedRef } from 'react-native-reanimated';",
      "import useCombinedRef from './useCombinedRef';",
      "import { InnerScroll } from './InnerScroll';",
      'export const ChatScroll = React.forwardRef<View, { testID?: string; swap?: number; onSeen?: (node: unknown) => void; children?: React.ReactNode }>(',
      '  ({ testID, swap = 0, onSeen, children }, ref) => {',
      '    const scrollViewRef = useAnimatedRef<View>();',
      '    const onRef = useCombinedRef(ref, scrollViewRef);',
      '    React.useEffect(() => {',
      '      onSeen?.(scrollViewRef.current);',
      '    }, [onSeen, swap]);',
      '    return (',
      '      <>',
      '        <InnerScroll key={swap} ref={onRef} testID={testID}>{children}</InnerScroll>',
      '        <View testID="sibling" />',
      '      </>',
      '    );',
      '  },',
      ');',
    ].join('\n'),
    ...extraFiles,
  };
}

describe('a combined forwarded and animated ref below a fragment root', () => {
  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'forwards node identity to both parent and local animated ref, replaces cleanly, and cleans up on unmount in %s',
    async target => {
      const ported = portSource(
        `nested-forward-combined/${target}`,
        combinedForwardSource(),
        target,
      );
      expect(statusOf(ported, 'ChatScroll')).toBe(PORT_STATUS.ported);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);

      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { ChatScroll: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      const instance = shallowRef<
        (ComponentPublicInstance & Pick<ISymbioteNode, 'setNativeProps'>) | null
      >(null);
      const swap = vueRef(0);
      const seen: unknown[] = [];
      animatedRefCalls.length = 0;
      fabric.reset();

      mount(ROOT_TAG, {
        render: (): VNode =>
          h(port.ChatScroll, {
            ref: instance,
            testID: 'inner',
            swap: swap.value,
            onSeen: (node: unknown) => {
              seen.push(node);
            },
          }),
      });
      await tick();

      const handle = instance.value;
      expect(handle).toBeTruthy();
      handle?.setNativeProps({ testID: 'forwarded-combined' });
      await nextTick();

      const nested = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'forwarded-combined',
      );
      expect(nested.map(node => node.viewName)).toEqual(['RCTView']);
      const [firstChild] = nested;
      if (!firstChild) throw new Error('missing first nested view');

      // Animated ref received the exact same underlying node as the forwarded handle targeted
      expect(seen.at(-1)).toBe(firstChild.handle);
      expect(animatedRefCalls).toEqual([firstChild.handle]);

      // Replacement: changing swap mounts a new inner view and updates both refs
      const firstWrites = vi.spyOn(firstChild.handle, 'setNativeProps');
      swap.value = 1;
      await nextTick();
      await tick();

      handle?.setNativeProps({ testID: 'forwarded-after-swap' });
      await nextTick();
      const swapped = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'forwarded-after-swap',
      );
      expect(swapped.map(node => node.viewName)).toEqual(['RCTView']);
      const [secondChild] = swapped;
      if (!secondChild) throw new Error('missing swapped nested view');
      expect(secondChild).not.toBe(firstChild);
      expect(seen.at(-1)).toBe(secondChild.handle);
      expect(animatedRefCalls).toEqual([firstChild.handle, secondChild.handle]);
      expect(firstWrites).not.toHaveBeenCalled();
      firstWrites.mockRestore();

      // Unmount: clears parent ref and stale handle writes do not reach the Fabric handle
      const secondWrites = vi.spyOn(secondChild.handle, 'setNativeProps');
      unmount(ROOT_TAG);
      expect(instance.value).toBeNull();
      expect(animatedRefCalls).toEqual([
        firstChild.handle,
        secondChild.handle,
        null,
      ]);
      handle?.setNativeProps({ testID: 'stale-after-unmount' });
      await tick();
      expect(secondWrites).not.toHaveBeenCalled();
      secondWrites.mockRestore();
      expect(
        live.findAllLive(live.appRoot(), () => true).map(node => node.viewName),
      ).toEqual(['#surface']);
    },
  );

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'refuses a helper merely named useCombinedRef with unsupported behavior in %s',
    target => {
      const ported = portSource(
        `nested-forward-fake-name/${target}`,
        combinedForwardSource({
          'useCombinedRef.ts': [
            "import { useCallback } from 'react';",
            "import type { Ref, RefCallback } from 'react';",
            'const useCombinedRef = <T>(...refs: Ref<T>[]): RefCallback<T> => {',
            '  return useCallback((value: T | null) => {',
            '    console.log(value, refs);',
            '  }, refs);',
            '};',
            'export default useCombinedRef;',
          ].join('\n'),
        }),
        target,
      );
      expect(statusOf(ported, 'ChatScroll')).toBe(
        'a forwarded ref below the root: no rule yet',
      );
    },
  );

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'refuses a combined ref that is also read outside a JSX ref attribute in %s',
    target => {
      const ported = portSource(
        `nested-forward-non-ref-use/${target}`,
        {
          'useCombinedRef.ts': USE_COMBINED_REF_SOURCE,
          'InnerScroll.tsx': CHILD_SOURCE,
          'index.tsx': [
            "import * as React from 'react';",
            "import { View } from 'react-native';",
            "import { useAnimatedRef } from 'react-native-reanimated';",
            "import useCombinedRef from './useCombinedRef';",
            "import { InnerScroll } from './InnerScroll';",
            'export const ChatScroll = React.forwardRef<View, { onCallback?: (cb: unknown) => void }>(',
            '  ({ onCallback }, ref) => {',
            '    const scrollViewRef = useAnimatedRef<View>();',
            '    const onRef = useCombinedRef(ref, scrollViewRef);',
            '    onCallback?.(onRef);',
            '    return (',
            '      <>',
            '        <InnerScroll ref={onRef} />',
            '        <View testID="sibling" />',
            '      </>',
            '    );',
            '  },',
            ');',
          ].join('\n'),
        },
        target,
      );
      expect(statusOf(ported, 'ChatScroll')).toBe(
        'a forwarded ref below the root: no rule yet',
      );
    },
  );
});
