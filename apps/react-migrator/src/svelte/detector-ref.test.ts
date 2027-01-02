// Hook-returned callback refs across branches in Svelte GestureDetector
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  hostInstance,
  mount,
  unmount,
} from '@symbiote-native/svelte/native-view-bridge';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const PARENT_FILE = fileURLToPath(
  new URL('./fixtures/detector-ref-parent.svelte', import.meta.url),
);
const ROOT_TAG = 90_972;
const fabric = installRecordingFabric();
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

const FILES = {
  'index.tsx': `
    import { Wrap, AnimatedWrap } from './Wrap';
    import { useViewRefHandler } from './useViewRefHandler';
    export function GestureDetector({
      animated,
      label,
      capture,
    }: {
      animated: boolean;
      label: string;
      capture: (node: unknown) => unknown;
    }) {
      const refHandler = useViewRefHandler(capture);
      if (animated) return <AnimatedWrap ref={refHandler} label={label} />;
      return <Wrap ref={refHandler} label={label} />;
    }
  `,
  'Wrap.tsx': `
    import { View } from 'react-native';
    export const Wrap = ({ label, ...props }: { label: string }) => <View testID={label} {...props} />;
    export const AnimatedWrap = ({ label, ...props }: { label: string }) => <View testID={label} {...props} />;
  `,
  'useViewRefHandler.ts': `
    import { useCallback } from 'react';
    export function useViewRefHandler(capture: (node: unknown) => unknown) {
      const refHandler = useCallback((node: unknown) => capture(node), [capture]);
      return refHandler;
    }
  `,
};

type IParentHandle = {
  setAnimated: (next: boolean) => void;
  setLabel: (next: string) => void;
  setCapture: (next: (node: unknown) => unknown) => void;
};

describe('Svelte GestureDetector hook-returned refHandler', () => {
  afterEach(() => {
    unmount(ROOT_TAG);
    fabric.reset();
  });

  it('ports GestureDetector and typechecks cleanly', () => {
    const ported = portSource('svelte-detector-ref', FILES, PORT_TARGET.svelte);

    expect(statusOf(ported, 'GestureDetector')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
  });

  it('tracks callback identity replacement, cleanup, and both branches', async () => {
    const ported = portSource(
      'svelte-detector-ref-live',
      FILES,
      PORT_TARGET.svelte,
    );
    const loaded = await import(
      /* @vite-ignore */ join(ported.outDir, 'index.ts')
    );
    const { default: Parent } = await import(/* @vite-ignore */ PARENT_FILE);

    const firstCalls: unknown[] = [];
    const firstCapture = (node: unknown) => {
      firstCalls.push(node);
      return () => firstCalls.push('cleanup-1');
    };
    const secondCalls: unknown[] = [];
    const secondCapture = (node: unknown) => {
      secondCalls.push(node);
    };

    let parent!: IParentHandle;
    mount(ROOT_TAG, Parent, {
      Target: loaded.GestureDetector,
      register: (handle: IParentHandle) => {
        parent = handle;
      },
      initialAnimated: false,
      initialLabel: 'first',
      initialCapture: firstCapture,
    });
    await tick();

    expect(firstCalls).toHaveLength(1);
    const firstNode = hostInstance(firstCalls[0]);
    expect(firstNode).toBeDefined();

    parent.setLabel('next');
    await tick();
    expect(firstCalls).toHaveLength(1);

    parent.setCapture(secondCapture);
    await tick();
    expect(firstCalls).toEqual([firstCalls[0], 'cleanup-1']);
    expect(secondCalls).toEqual([firstCalls[0]]);

    parent.setAnimated(true);
    await tick();
    expect(secondCalls).toHaveLength(3);
    expect(secondCalls[1]).toBeNull();
    const secondNode = hostInstance(secondCalls[2]);
    expect(secondNode).toBeDefined();
    expect(secondNode).not.toBe(firstNode);

    unmount(ROOT_TAG);
    await tick();
    expect(secondCalls).toEqual([firstCalls[0], null, secondCalls[2], null]);
  });
});
