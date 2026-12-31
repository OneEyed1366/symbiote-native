// Combined forwarded + local animated ref below a fragment root in an Angular port
import '@angular/compiler';
import { Component, ViewChild, signal } from '@angular/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../../angular/aot-build';
import { typecheckPort } from '../../oracle/typecheck';
import '../../slow-compile.fixture';
import { PORT_STATUS } from '../ledger';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const animatedRefCalls: unknown[] = [];

vi.mock('react-native-reanimated', () => ({
  useAnimatedRef: makeAnimatedRef,
}));
vi.mock('@symbiote-native/reanimated/angular', () => ({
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

const INNER_SCROLL_SOURCE = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'export const InnerScroll = React.forwardRef<View, { testID?: string; children?: React.ReactNode }>(',
  '  ({ testID, children }, ref) => <View ref={ref} testID={testID}>{children}</View>,',
  ');',
].join('\n');

function combinedForwardFiles(
  indexBody?: string,
  extraFiles: Record<string, string> = {},
): Record<string, string> {
  return {
    'useCombinedRef.ts': USE_COMBINED_REF_SOURCE,
    'InnerScroll.tsx': INNER_SCROLL_SOURCE,
    'index.tsx':
      indexBody ??
      [
        "import * as React from 'react';",
        "import { View } from 'react-native';",
        "import { useAnimatedRef } from 'react-native-reanimated';",
        "import useCombinedRef from './useCombinedRef';",
        "import { InnerScroll } from './InnerScroll';",
        'export const ChatScroll = React.forwardRef<View, { testID?: string; onSeen?: (node: unknown) => void; children?: React.ReactNode }>(',
        '  ({ testID, onSeen, children }, ref) => {',
        '    const scrollViewRef = useAnimatedRef<View>();',
        '    const onRef = useCombinedRef(ref, scrollViewRef);',
        '    React.useEffect(() => {',
        '      onSeen?.(scrollViewRef.current);',
        '    }, [onSeen]);',
        '    return (',
        '      <>',
        '        <InnerScroll ref={onRef} testID={testID}>{children}</InnerScroll>',
        '        <View testID="sibling" />',
        '      </>',
        '    );',
        '  },',
        ');',
      ].join('\n'),
    ...extraFiles,
  };
}

const ported = portSource(
  'angular-chat-combined-ref',
  combinedForwardFiles(),
  PORT_TARGET.angular,
);
const isPorted = statusOf(ported, 'ChatScroll') === PORT_STATUS.ported;
const aotDir = `${ported.outDir}-aot`;
if (isPorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
const loaded = isPorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : { ChatScroll: class {} };

const ROOT_TAG = 90_945;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

const shown = signal(true);
const seen: unknown[] = [];
const onSeen = (node: unknown) => {
  seen.push(node);
};
let active:
  { setNativeProps: (props: Record<string, unknown>) => void } | undefined;

@Component({
  selector: 'angular-chat-scroll-app',
  standalone: true,
  imports: [loaded.ChatScroll],
  template:
    '@if (shown()) { <ChatScroll #chat testID="inner" [onSeen]="onSeen" /> }',
})
class ChatScrollApp {
  readonly shown = shown;
  readonly onSeen = onSeen;

  @ViewChild('chat')
  set chat(
    value:
      { setNativeProps: (props: Record<string, unknown>) => void } | undefined,
  ) {
    active = value;
  }
}
registerComposedComponent('angular-chat-scroll-app');

describe('Angular combined forwarded and animated ref below a fragment root', () => {
  afterEach(() => {
    active = undefined;
    seen.length = 0;
    animatedRefCalls.length = 0;
    shown.set(true);
    unmount(ROOT_TAG);
  });

  it('passes strict AOT, forwards node identity to parent and animated ref, keeps sibling, and detaches cleanly', async () => {
    expect(statusOf(ported, 'ChatScroll')).toBe(PORT_STATUS.ported);
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);

    fabric.reset();
    animatedRefCalls.length = 0;
    seen.length = 0;
    shown.set(true);
    mount(ROOT_TAG, ChatScrollApp);
    await tick();
    await tick();

    const sibling = live.findAllLive(
      live.appRoot(),
      node => node.props.testID === 'sibling',
    );
    expect(sibling.map(node => node.viewName)).toEqual(['RCTView']);

    expect(active).toBeTruthy();
    expect(animatedRefCalls.some(value => value !== null)).toBe(true);
    expect(seen.some(value => value !== null)).toBe(true);

    active?.setNativeProps({ testID: 'forwarded-combined' });
    await tick();
    const marked = live.findAllLive(
      live.appRoot(),
      node => node.props.testID === 'forwarded-combined',
    );
    expect(marked.map(node => node.viewName)).toEqual(['RCTView']);
    const firstHandle = marked[0]!.handle;

    const detached = active;
    shown.set(false);
    await tick();
    await tick();

    expect(animatedRefCalls.at(-1)).toBeNull();
    expect(() => detached?.setNativeProps({ testID: 'stale' })).not.toThrow();
    await tick();
    expect(live.nodeOf(firstHandle).props.testID).toBe('forwarded-combined');
    expect(
      live.findAllLive(live.appRoot(), node => node.viewName !== '#surface'),
    ).toEqual([]);
  });

  it('forwards a combined ref through a default-exported forwardRef child without ISymbioteNode mismatch', () => {
    const result = portSource(
      'angular-chat-combined-default-forward-ref',
      combinedForwardFiles(
        [
          "import * as React from 'react';",
          "import { View } from 'react-native';",
          "import { useAnimatedRef } from 'react-native-reanimated';",
          "import useCombinedRef from './useCombinedRef';",
          "import DefaultInner from './DefaultInner';",
          'export const ChatScroll = React.forwardRef<View, { testID?: string; children?: React.ReactNode }>(',
          '  ({ testID, children }, ref) => {',
          '    const scrollViewRef = useAnimatedRef<View>();',
          '    const onRef = useCombinedRef(ref, scrollViewRef);',
          '    return (',
          '      <>',
          '        <DefaultInner ref={onRef} testID={testID}>{children}</DefaultInner>',
          '        <View testID="sibling" />',
          '      </>',
          '    );',
          '  },',
          ');',
        ].join('\n'),
        {
          'DefaultInner.tsx': [
            "import * as React from 'react';",
            "import { View } from 'react-native';",
            'const DefaultInner = React.forwardRef<View, { testID?: string; children?: React.ReactNode }>(',
            '  ({ testID, children }, ref) => <View ref={ref} testID={testID}>{children}</View>,',
            ');',
            'export default DefaultInner;',
          ].join('\n'),
        },
      ),
      PORT_TARGET.angular,
    );
    expect(statusOf(result, 'ChatScroll')).toBe(PORT_STATUS.ported);
    expect(typecheckPort(result.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it('refuses a combined ref paired with a plain useRef', () => {
    const result = portSource(
      'angular-chat-combined-plain-ref',
      combinedForwardFiles(
        [
          "import * as React from 'react';",
          "import { View } from 'react-native';",
          "import useCombinedRef from './useCombinedRef';",
          "import { InnerScroll } from './InnerScroll';",
          'export const ChatScroll = React.forwardRef<View, { testID?: string }>(',
          '  ({ testID }, ref) => {',
          '    const localRef = React.useRef<View>(null);',
          '    const onRef = useCombinedRef(ref, localRef);',
          '    return <><InnerScroll ref={onRef} testID={testID} /><View /></>;',
          '  },',
          ');',
        ].join('\n'),
      ),
      PORT_TARGET.angular,
    );
    expect(statusOf(result, 'ChatScroll')).toBe(
      'a forwarded ref below the root: no rule yet',
    );
  });

  it('refuses a combined ref helper that does not match the verified shape', () => {
    const result = portSource(
      'angular-chat-combined-bad-helper',
      combinedForwardFiles(undefined, {
        'useCombinedRef.ts':
          'export default (...refs: unknown[]) => (value: unknown) => { console.log(refs, value); };',
      }),
      PORT_TARGET.angular,
    );
    expect(statusOf(result, 'ChatScroll')).toBe(
      'a forwarded ref below the root: no rule yet',
    );
  });

  it('refuses a combined ref used outside a single ref attribute', () => {
    const result = portSource(
      'angular-chat-combined-multi-use',
      combinedForwardFiles(
        [
          "import * as React from 'react';",
          "import { View } from 'react-native';",
          "import { useAnimatedRef } from 'react-native-reanimated';",
          "import useCombinedRef from './useCombinedRef';",
          "import { InnerScroll } from './InnerScroll';",
          'export const ChatScroll = React.forwardRef<View, { testID?: string }>(',
          '  ({ testID }, ref) => {',
          '    const scrollViewRef = useAnimatedRef<View>();',
          '    const onRef = useCombinedRef(ref, scrollViewRef);',
          '    return <><InnerScroll ref={onRef} testID={testID} /><View ref={onRef} /></>;',
          '  },',
          ');',
        ].join('\n'),
      ),
      PORT_TARGET.angular,
    );
    expect(statusOf(result, 'ChatScroll')).toBe(
      'a forwarded ref below the root: no rule yet',
    );
  });
});
