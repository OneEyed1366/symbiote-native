// Combined forwarded + animated ref on a wrapper component spreading rest in a Svelte port
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { IHostInstance } from '@symbiote-native/svelte';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_STATUS } from '../port/ledger';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const animatedRefCalls: unknown[] = [];

vi.mock('@symbiote-native/reanimated/svelte', () => ({
  useAnimatedRef: () => {
    const animatedRef = Object.assign(
      (node: unknown) => {
        animatedRefCalls.push(node);
        animatedRef.current = node;
      },
      { current: null as unknown },
    );
    return animatedRef;
  },
}));

const PARENT_FILE = fileURLToPath(
  new URL('./fixtures/nested-combined-ref-parent.svelte', import.meta.url),
);
const ROOT_TAG = 90_981;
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
  "import type { ViewProps } from 'react-native';",
  'export const InnerScroll = React.forwardRef<View, ViewProps>(',
  '  ({ children, ...rest }, ref) => <View ref={ref} {...rest}>{children}</View>,',
  ');',
].join('\n');

function combinedForwardSource(): Record<string, string> {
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
      '  ({ testID, swap = 0, onSeen, children, ...rest }, ref) => {',
      '    const scrollViewRef = useAnimatedRef<View>();',
      '    const onRef = useCombinedRef(ref, scrollViewRef);',
      '    React.useEffect(() => {',
      '      queueMicrotask(() => onSeen?.(scrollViewRef.current));',
      '    }, [onSeen, swap]);',
      '    return (',
      '      <>',
      '        {swap === 0 ? (',
      '          <InnerScroll ref={onRef} {...rest} testID={testID}>{children}</InnerScroll>',
      '        ) : (',
      '          <View>',
      '            <InnerScroll ref={onRef} {...rest} testID={testID}>{children}</InnerScroll>',
      '          </View>',
      '        )}',
      '        <View testID="sibling" />',
      '      </>',
      '    );',
      '  },',
      ');',
    ].join('\n'),
  };
}

type IControls = {
  setSwap: (next: number) => void;
  setTestID: (next: string) => void;
};

describe('Svelte combined forwarded + animated ref below a fragment root', () => {
  afterEach(() => {
    unmount(ROOT_TAG);
    fabric.reset();
    animatedRefCalls.length = 0;
  });

  it('ports, typechecks, propagates live identity across swaps, and cleans up on unmount', async () => {
    const ported = portSource(
      'svelte-nested-forward-combined/live',
      combinedForwardSource(),
      PORT_TARGET.svelte,
    );
    expect(statusOf(ported, 'ChatScroll')).toBe(PORT_STATUS.ported);
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);

    const port = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const { default: Parent } = await import(/* @vite-ignore */ PARENT_FILE);

    const attached: Array<IHostInstance | null> = [];
    const seen: unknown[] = [];
    let controls!: IControls;

    mount(ROOT_TAG, Parent, {
      Target: port.ChatScroll,
      register: (next: IControls) => {
        controls = next;
      },
      onAttach: (node: IHostInstance | null) => {
        attached.push(node);
      },
      onSeen: (node: unknown) => {
        seen.push(node);
      },
      initialTestID: 'chat-1',
    });
    await tick();

    const firstHandle = attached.at(-1);
    expect(firstHandle).not.toBeNull();
    if (!firstHandle) throw new Error('missing first attached handle');
    const [firstNode] = live.findAllLive(
      live.appRoot(),
      node => node.props.testID === 'chat-1',
    );
    expect(firstNode?.viewName).toBe('RCTView');
    expect(firstHandle).toBe(firstNode.handle);
    expect(animatedRefCalls).toEqual([firstNode.handle]);
    expect(seen.at(-1)).toBe(firstNode.handle);

    // Swap re-creates inner node; old handle gets no writes, both refs get new node
    const firstWrites = vi.spyOn(firstNode.handle, 'setNativeProps');
    controls.setTestID('chat-2');
    controls.setSwap(1);
    await tick();
    expect(firstWrites).not.toHaveBeenCalled();
    firstWrites.mockRestore();

    const secondHandle = attached.at(-1);
    expect(secondHandle).not.toBeNull();
    expect(secondHandle).not.toBe(firstHandle);
    const [secondNode] = live.findAllLive(
      live.appRoot(),
      node => node.props.testID === 'chat-2',
    );
    expect(secondNode?.viewName).toBe('RCTView');
    expect(secondNode).not.toBe(firstNode);
    expect(secondHandle).toBe(secondNode.handle);
    expect(seen.at(-1)).toBe(secondNode.handle);
    expect(animatedRefCalls).toEqual([
      firstNode.handle,
      null,
      secondNode.handle,
    ]);

    // Unmount detaches parent and animated ref and leaves no live views
    const secondWrites = vi.spyOn(secondNode.handle, 'setNativeProps');
    unmount(ROOT_TAG);
    await tick();
    expect(attached.at(-1)).toBeNull();
    expect(animatedRefCalls).toEqual([
      firstNode.handle,
      null,
      secondNode.handle,
      null,
    ]);
    expect(secondWrites).not.toHaveBeenCalled();
    secondWrites.mockRestore();
    expect(
      live.findAllLive(
        live.appRoot(),
        node =>
          node.props.testID === 'chat-1' ||
          node.props.testID === 'chat-2' ||
          node.props.testID === 'sibling',
      ),
    ).toEqual([]);
  });

  it('keeps useRef + forwarded ref combined on host tags ported and typechecked (KeyboardAvoidingView shape)', () => {
    const ported = portSource(
      'svelte-nested-forward-combined/avoiding-view',
      {
        'useCombinedRef.ts': USE_COMBINED_REF_SOURCE,
        'index.tsx': [
          "import * as React from 'react';",
          "import { View } from 'react-native';",
          "import type { ViewProps } from 'react-native';",
          "import useCombinedRef from './useCombinedRef';",
          'export const AvoidingView = React.forwardRef<View, ViewProps & { isPosition?: boolean }>(',
          '  ({ children, isPosition = false, ...rest }, ref) => {',
          '    const internalRef = React.useRef<View | null>(null);',
          '    const combinedRef = useCombinedRef(internalRef, ref);',
          '    if (isPosition) {',
          '      return <View ref={combinedRef} {...rest}><View>{children}</View></View>;',
          '    }',
          '    return <View ref={combinedRef} {...rest}>{children}</View>;',
          '  },',
          ');',
        ].join('\n'),
      },
      PORT_TARGET.svelte,
    );
    expect(statusOf(ported, 'AvoidingView')).toBe(PORT_STATUS.ported);
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
  });
});
