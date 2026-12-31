// Memoized local+forwarded ref handler across conditional branches in a Svelte port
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

const PARENT_FILE = fileURLToPath(
  new URL('./fixtures/memoized-combined-ref-parent.svelte', import.meta.url),
);
const ROOT_TAG = 90_974;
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

type IMemoizedCaseOptions = {
  handlerBody?: string;
  markerLine?: string;
  deps?: string;
  localDecl?: string;
  extraUse?: string;
  withRest?: boolean;
};

function memoizedTextSource(
  options: IMemoizedCaseOptions = {},
): Record<string, string> {
  const restDestructure = options.withRest === false ? '' : ', ...rest';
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
      `  const { onPress, onLongPress, ref, onSeen, onCallback${restDestructure} } = props;`,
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
      `      <RNText onPress={onPress} onLongPress={onLongPress} ref={refHandler}${options.withRest === false ? '' : ' {...rest}'} />`,
      '    </GestureWrapper>',
      '  ) : (',
      `    <RNText ref={refHandler}${options.withRest === false ? '' : ' {...rest}'} />`,
      '  );',
      '};',
    ].join('\n'),
  };
}

type IControls = {
  setPress: (next: (() => void) | undefined) => void;
  setLongPress: (next: (() => void) | undefined) => void;
  setTarget: (next: (node: IHostInstance | null) => void) => void;
};

const REFUSAL_REASON = 'a ref other than the forwarded one';

describe('Svelte memoized local+forwarded ref handler', () => {
  afterEach(() => {
    unmount(ROOT_TAG);
    fabric.reset();
  });

  it('ports both branches with literal marker and typechecks cleanly', () => {
    const ported = portSource(
      'svelte-memoized-combined-ref/typecheck',
      memoizedTextSource(),
      PORT_TARGET.svelte,
    );
    expect(statusOf(ported, 'LegacyText')).toBe(PORT_STATUS.ported);
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
  });

  it('attaches both branches, handles target updates, preserves local reads, and detaches on unmount', async () => {
    const ported = portSource(
      'svelte-memoized-combined-ref/live',
      memoizedTextSource(),
      PORT_TARGET.svelte,
    );
    expect(statusOf(ported, 'LegacyText')).toBe(PORT_STATUS.ported);
    const port = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const { default: Parent } = await import(/* @vite-ignore */ PARENT_FILE);

    const firstTargetCalls: Array<IHostInstance | null> = [];
    const seen: unknown[] = [];
    let controls!: IControls;

    mount(ROOT_TAG, Parent, {
      Target: port.LegacyText,
      register: (next: IControls) => {
        controls = next;
      },
      initialTarget: (node: IHostInstance | null) => {
        firstTargetCalls.push(node);
      },
      onSeen: (node: unknown) => {
        seen.push(node);
      },
    });
    await tick();

    // Unwrapped branch attached
    const firstHandle = firstTargetCalls.at(-1);
    expect(firstHandle).not.toBeNull();
    if (!firstHandle) throw new Error('missing unwrapped handle');
    firstHandle.setNativeProps({ testID: 'unwrapped-1' });
    await tick();
    const [firstNode] = live.findAllLive(
      live.appRoot(),
      node => node.props.testID === 'unwrapped-1',
    );
    expect(firstNode?.viewName).toBe('RCTText');
    expect(seen.at(-1)).toBe(firstNode.handle);

    // Swap caller target without remounting branch
    const secondTargetCalls: Array<IHostInstance | null> = [];
    controls.setTarget((node: IHostInstance | null) => {
      secondTargetCalls.push(node);
    });
    await tick();
    expect(firstTargetCalls.at(-1)).toBeNull();
    expect(secondTargetCalls.at(-1)).toBe(firstHandle);

    // Swap to wrapped branch
    const firstWrites = vi.spyOn(firstNode.handle, 'setNativeProps');
    controls.setPress(() => {});
    await tick();
    const secondHandle = secondTargetCalls.at(-1);
    expect(secondHandle).not.toBeNull();
    expect(secondHandle).not.toBe(firstHandle);
    if (!secondHandle) throw new Error('missing wrapped handle');
    secondHandle.setNativeProps({ testID: 'wrapped-2' });
    await tick();
    const [secondNode] = live.findAllLive(
      live.appRoot(),
      node => node.props.testID === 'wrapped-2',
    );
    expect(secondNode?.viewName).toBe('RCTText');
    expect(secondNode).not.toBe(firstNode);
    expect(firstWrites).not.toHaveBeenCalled();
    expect(seen.at(-1)).toBe(secondNode.handle);
    firstWrites.mockRestore();

    // Swap back to unwrapped branch
    const secondWrites = vi.spyOn(secondNode.handle, 'setNativeProps');
    controls.setPress(undefined);
    await tick();
    const thirdHandle = secondTargetCalls.at(-1);
    expect(thirdHandle).not.toBeNull();
    expect(thirdHandle).not.toBe(secondHandle);
    if (!thirdHandle) throw new Error('missing restored handle');
    thirdHandle.setNativeProps({ testID: 'unwrapped-3' });
    await tick();
    const [thirdNode] = live.findAllLive(
      live.appRoot(),
      node => node.props.testID === 'unwrapped-3',
    );
    expect(thirdNode?.viewName).toBe('RCTText');
    expect(thirdNode).not.toBe(secondNode);
    expect(secondWrites).not.toHaveBeenCalled();
    expect(seen.at(-1)).toBe(thirdNode.handle);
    secondWrites.mockRestore();

    // Unmount detaches caller target and leaves no live text node mounted
    unmount(ROOT_TAG);
    await tick();
    expect(secondTargetCalls.at(-1)).toBeNull();
    expect(
      live.findAllLive(live.appRoot(), node => node.viewName === 'RCTText'),
    ).toEqual([]);
  });

  it('forwards caller attachment even without a rest spread', async () => {
    const ported = portSource(
      'svelte-memoized-combined-ref/no-rest',
      memoizedTextSource({ withRest: false }),
      PORT_TARGET.svelte,
    );
    expect(statusOf(ported, 'LegacyText')).toBe(PORT_STATUS.ported);
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);

    const port = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const { default: Parent } = await import(/* @vite-ignore */ PARENT_FILE);
    const calls: Array<IHostInstance | null> = [];
    mount(ROOT_TAG, Parent, {
      Target: port.LegacyText,
      register: () => {},
      initialTarget: (node: IHostInstance | null) => {
        calls.push(node);
      },
      onSeen: () => {},
    });
    await tick();
    expect(calls).toHaveLength(1);
    expect(calls[0]).not.toBeNull();
    unmount(ROOT_TAG);
    await tick();
    expect(calls).toHaveLength(2);
    expect(calls[1]).toBeNull();
  });

  it('refuses memoized handler with non-literal marker assignment', () => {
    const ported = portSource(
      'svelte-memoized-ref-unsafe-marker',
      memoizedTextSource({
        markerLine: '    handler.rngh = Boolean(onPress);',
      }),
      PORT_TARGET.svelte,
    );
    expect(statusOf(ported, 'LegacyText')).toBe(REFUSAL_REASON);
  });

  it('refuses memoized handler with stale deps missing ref', () => {
    const ported = portSource(
      'svelte-memoized-ref-missing-dep',
      memoizedTextSource({ deps: '[]' }),
      PORT_TARGET.svelte,
    );
    expect(statusOf(ported, 'LegacyText')).toBe(REFUSAL_REASON);
  });

  it('refuses memoized handler with extra side effect', () => {
    const ported = portSource(
      'svelte-memoized-ref-side-effect',
      memoizedTextSource({
        handlerBody: [
          '      textRef.current = node;',
          '      console.log(node);',
          '      if (!ref) return;',
          "      if (typeof ref === 'function') ref(node); else ref.current = node;",
        ].join('\n'),
      }),
      PORT_TARGET.svelte,
    );
    expect(statusOf(ported, 'LegacyText')).toBe(REFUSAL_REASON);
  });

  it('refuses memoized handler writing to a non-useRef target', () => {
    const ported = portSource(
      'svelte-memoized-ref-non-useref',
      memoizedTextSource({
        localDecl:
          '  const textRef: { current: RNText | null } = { current: null };',
      }),
      PORT_TARGET.svelte,
    );
    expect(statusOf(ported, 'LegacyText')).toBe(REFUSAL_REASON);
  });

  it('refuses memoized handler read outside JSX ref attributes', () => {
    const ported = portSource(
      'svelte-memoized-ref-extra-read',
      memoizedTextSource({ extraUse: 'onCallback?.(refHandler);' }),
      PORT_TARGET.svelte,
    );
    expect(statusOf(ported, 'LegacyText')).toBe(REFUSAL_REASON);
  });
});
