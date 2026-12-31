// Memoized local+forwarded ref handler keeps identity across conditional swaps
import {
  defineComponent,
  h,
  nextTick,
  ref as vueRef,
  shallowRef,
} from '@vue/runtime-core';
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

const ROOT_TAG = 90_942;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

const WRAPPER_SOURCE = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'export const GestureWrapper = ({ children }: { children?: React.ReactNode }) => {',
  '  return <View testID="gesture-wrapper">{children}</View>;',
  '};',
].join('\n');

type IMemoizedCaseOptions = {
  handlerBody?: string;
  markerLine?: string;
  deps?: string;
  localDecl?: string;
  extraUse?: string;
  useCustomTarget?: boolean;
};

const DEFAULT_HANDLER_BODY = [
  '      textRef.current = node;',
  '      if (!ref) {',
  '        return;',
  '      }',
  "      if (typeof ref === 'function') {",
  '        ref(node);',
  '      } else {',
  '        ref.current = node;',
  '      }',
].join('\n');

function memoizedTextSource(
  options: IMemoizedCaseOptions = {},
): Record<string, string> {
  return {
    'GestureWrapper.tsx': WRAPPER_SOURCE,
    'index.tsx': [
      "import type { ComponentRef, Ref } from 'react';",
      "import React, { useEffect, useMemo, useRef } from 'react';",
      "import type { TextProps as RNTextProps } from 'react-native';",
      "import { Text as RNText } from 'react-native';",
      "import { GestureWrapper } from './GestureWrapper';",
      'type TextProps = RNTextProps & {',
      '  ref?: Ref<ComponentRef<typeof RNText> | null>;',
      '  onSeen?: (node: unknown) => void;',
      '  onCallback?: (cb: unknown) => void;',
      '};',
      'type RNGHTextRef = Ref<ComponentRef<typeof RNText> | null> & { rngh?: boolean };',
      'export const LegacyText = (props: TextProps) => {',
      '  const { onPress, onLongPress, ref, onSeen, onCallback, ...rest } = props;',
      options.localDecl ?? '  const textRef = useRef<RNText | null>(null);',
      '  const refHandler = useMemo(() => {',
      '    const handler: RNGHTextRef = (node: ComponentRef<typeof RNText> | null) => {',
      options.handlerBody ?? DEFAULT_HANDLER_BODY,
      '    };',
      options.markerLine ?? '    handler.rngh = true;',
      '    return handler;',
      `  }, ${options.deps ?? '[ref]'});`,
      options.extraUse ? `  ${options.extraUse}` : '',
      '  useEffect(() => {',
      '    onSeen?.(textRef.current);',
      '  }, [onSeen, onPress, onLongPress]);',
      '  return onPress || onLongPress ? (',
      '    <GestureWrapper>',
      `      <${options.useCustomTarget ? 'GestureWrapper' : 'RNText'} onPress={onPress} onLongPress={onLongPress} ref={refHandler} {...rest} />`,
      '    </GestureWrapper>',
      '  ) : (',
      `    <${options.useCustomTarget ? 'GestureWrapper' : 'RNText'} ref={refHandler} {...rest} />`,
      '  );',
      '};',
    ].join('\n'),
  };
}

const REFUSAL_REASON = 'a forwarded ref below the root: no rule yet';

describe('a memoized local and forwarded ref handler across conditional wrapped branches', () => {
  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'preserves node identity across wrapped and unwrapped swaps, keeps local reads, and cleans up in %s',
    async target => {
      const ported = portSource(
        `memoized-combined-ref/${target}`,
        memoizedTextSource(),
        target,
      );
      expect(statusOf(ported, 'LegacyText')).toBe(PORT_STATUS.ported);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);

      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { LegacyText: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      const instance = shallowRef<
        (ComponentPublicInstance & Pick<ISymbioteNode, 'setNativeProps'>) | null
      >(null);
      const hasPress = vueRef(false);
      const seen: unknown[] = [];
      fabric.reset();

      mount(ROOT_TAG, {
        render: (): VNode =>
          h(
            defineComponent({
              setup: () => () =>
                h(
                  port.LegacyText,
                  {
                    ref: instance,
                    testID: 'legacy-text',
                    onPress: hasPress.value ? () => {} : undefined,
                    onSeen: (node: unknown) => {
                      seen.push(node);
                    },
                  },
                  () => 'hello',
                ),
            }),
          ),
      });
      await tick();

      const handle = instance.value;
      expect(handle).toBeTruthy();
      handle?.setNativeProps({ testID: 'unwrapped-1' });
      await nextTick();
      const first = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'unwrapped-1',
      );
      expect(first.map(node => node.viewName)).toEqual(['RCTText']);
      const [firstNode] = first;
      if (!firstNode) throw new Error('missing initial unwrapped text');
      expect(seen.at(-1)).toBe(firstNode.handle);

      // Swap to wrapped branch
      const firstWrites = vi.spyOn(firstNode.handle, 'setNativeProps');
      hasPress.value = true;
      await nextTick();
      await tick();

      handle?.setNativeProps({ testID: 'wrapped-2' });
      await nextTick();
      const second = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'wrapped-2',
      );
      expect(second.map(node => node.viewName)).toEqual(['RCTText']);
      const [secondNode] = second;
      if (!secondNode) throw new Error('missing wrapped text');
      expect(secondNode).not.toBe(firstNode);
      expect(firstWrites).not.toHaveBeenCalled();
      expect(seen.at(-1)).toBe(secondNode.handle);
      firstWrites.mockRestore();

      // Swap back to unwrapped branch
      const secondWrites = vi.spyOn(secondNode.handle, 'setNativeProps');
      hasPress.value = false;
      await nextTick();
      await tick();

      handle?.setNativeProps({ testID: 'unwrapped-3' });
      await nextTick();
      const third = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'unwrapped-3',
      );
      expect(third.map(node => node.viewName)).toEqual(['RCTText']);
      const [thirdNode] = third;
      if (!thirdNode) throw new Error('missing restored unwrapped text');
      expect(thirdNode).not.toBe(secondNode);
      expect(secondWrites).not.toHaveBeenCalled();
      expect(seen.at(-1)).toBe(thirdNode.handle);
      secondWrites.mockRestore();

      // Unmount clears parent ref and blocks stale handle writes
      const thirdWrites = vi.spyOn(thirdNode.handle, 'setNativeProps');
      unmount(ROOT_TAG);
      expect(instance.value).toBeNull();
      handle?.setNativeProps({ testID: 'stale-after-unmount' });
      await tick();
      expect(thirdWrites).not.toHaveBeenCalled();
      thirdWrites.mockRestore();
      expect(
        live.findAllLive(live.appRoot(), () => true).map(node => node.viewName),
      ).toEqual(['#surface']);
    },
  );

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'refuses memoized handler with extra side effect in %s',
    target => {
      const ported = portSource(
        `memoized-ref-side-effect/${target}`,
        memoizedTextSource({
          handlerBody: [
            '      textRef.current = node;',
            '      console.log(node);',
            '      if (!ref) return;',
            "      if (typeof ref === 'function') ref(node); else ref.current = node;",
          ].join('\n'),
        }),
        target,
      );
      expect(statusOf(ported, 'LegacyText')).toBe(REFUSAL_REASON);
    },
  );

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'refuses memoized handler with stale deps missing ref in %s',
    target => {
      const ported = portSource(
        `memoized-ref-missing-dep/${target}`,
        memoizedTextSource({ deps: '[]' }),
        target,
      );
      expect(statusOf(ported, 'LegacyText')).toBe(REFUSAL_REASON);
    },
  );

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'refuses memoized handler writing to a non-useRef target in %s',
    target => {
      const ported = portSource(
        `memoized-ref-non-useref/${target}`,
        memoizedTextSource({
          localDecl:
            '  const textRef: { current: RNText | null } = { current: null };',
        }),
        target,
      );
      expect(statusOf(ported, 'LegacyText')).toBe(REFUSAL_REASON);
    },
  );

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'refuses memoized handler with non-literal marker assignment in %s',
    target => {
      const ported = portSource(
        `memoized-ref-unsafe-marker/${target}`,
        memoizedTextSource({
          markerLine: '    handler.rngh = Boolean(onPress);',
        }),
        target,
      );
      expect(statusOf(ported, 'LegacyText')).toBe(REFUSAL_REASON);
    },
  );

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'refuses memoized handler read outside JSX ref attributes in %s',
    target => {
      const ported = portSource(
        `memoized-ref-extra-read/${target}`,
        memoizedTextSource({ extraUse: 'onCallback?.(refHandler);' }),
        target,
      );
      expect(statusOf(ported, 'LegacyText')).toBe(REFUSAL_REASON);
    },
  );

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'refuses memoized handler passed to a non-host component in %s',
    target => {
      const ported = portSource(
        `memoized-ref-custom-target/${target}`,
        memoizedTextSource({ useCustomTarget: true }),
        target,
      );
      expect(statusOf(ported, 'LegacyText')).toBe(REFUSAL_REASON);
    },
  );
});
