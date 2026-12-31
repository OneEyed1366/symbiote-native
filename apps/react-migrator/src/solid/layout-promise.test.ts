import type { JSX } from 'solid-js';
import { join } from 'node:path';
import { assert, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/solid';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const ROOT_TAG = 90_891;
const fabric = installRecordingFabric();
const ported = portSource(
  'layout-promise-solid',
  {
    'index.tsx': `
      import { useCallback, useEffect, useMemo, useRef } from 'react';
      import { View } from 'react-native';
      export const shot: { capture?: () => Promise<number> } = {};
      export function Shot() {
        const resolveLayout = useRef<((width: number) => void) | null>(null);
        const firstLayout = useMemo(() => new Promise<number>(resolve => {
          resolveLayout.current = resolve;
        }), []);
        const capture = useCallback(() => firstLayout.then(width => width), [firstLayout]);
        useEffect(() => {
          shot.capture = capture;
          return () => { delete shot.capture; };
        }, []);
        const onLayout = useCallback(e => {
          if (resolveLayout.current) {
            resolveLayout.current(e.nativeEvent.layout.width);
            resolveLayout.current = null;
          }
        }, []);
        return <View testID="shot" onLayout={onLayout} />;
      }`,
  },
  PORT_TARGET.solid,
);
const port: {
  Shot: () => JSX.Element;
  shot: { capture?: () => Promise<number> };
} = await import(/* @vite-ignore */ join(ported.outDir, 'index.tsx'));
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

it.each(['before', 'after'])(
  'captures the first layout when requested %s it',
  async order => {
    fabric.reset();
    mount(ROOT_TAG, port.Shot);
    try {
      await tick();
      const { capture } = port.shot;
      assert(capture);
      const live = createLiveTree(fabric);
      const target = live.findLive(
        live.appRoot(),
        node => node.props.testID === 'shot',
      )?.instanceHandle;
      assert(target);
      const widths: number[] = [];
      const request = () => capture().then(width => widths.push(width));
      if (order === 'before') void request();
      await tick();
      expect(widths).toEqual([]);
      fabric.fireEvent(target, 'topLayout', { layout: { width: 120 } });
      if (order === 'after') void request();
      await tick();
      expect(widths).toEqual([120]);
      fabric.fireEvent(target, 'topLayout', { layout: { width: 240 } });
      void request();
      await tick();
      expect(widths).toEqual([120, 120]);
    } finally {
      unmount(ROOT_TAG);
    }
    expect(port.shot.capture).toBeUndefined();
  },
);
