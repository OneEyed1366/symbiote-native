// Attach, update, and detach of a `VirtualDetector` `useCallback` ref against a real wrapper
import { defineComponent, h, nextTick, ref } from '@vue/runtime-core';
import type { Component, VNode } from '@vue/runtime-core';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findNodeHandle, mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const ROOT_TAG = 90_976;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

const FILES = {
  'index.tsx': [
    "import type { PropsWithChildren } from 'react';",
    "import React, { useCallback, useRef, useState } from 'react';",
    "import { findNodeHandle } from 'react-native';",
    "import { Wrap } from './Wrap';",
    'export function VirtualDetector({',
    '  label,',
    '  onTag,',
    '  children,',
    '}: PropsWithChildren<{',
    '  label: string;',
    '  onTag: (tag: number, node: unknown) => void;',
    '}>) {',
    '  const viewRef = useRef<unknown>(null);',
    '  const [viewTag, setViewTag] = useState<number>(-1);',
    '  const handleRef = useCallback(',
    '    (node: unknown) => {',
    '      viewRef.current = node;',
    '      if (node) {',
    '        const tag = findNodeHandle(node as never) ?? -1;',
    '        setViewTag(tag);',
    '        onTag(tag, node);',
    '      } else {',
    '        setViewTag(-1);',
    '        onTag(-1, null);',
    '      }',
    '    },',
    '    [children],',
    '  );',
    '  return (',
    '    <Wrap ref={handleRef} label={label} viewTag={viewTag}>',
    '      {children}',
    '    </Wrap>',
    '  );',
    '}',
  ].join('\n'),
  'Wrap.tsx': [
    "import type { PropsWithChildren } from 'react';",
    "import React from 'react';",
    "import { View } from 'react-native';",
    'export const Wrap = ({',
    '  label,',
    '  viewTag,',
    '  ...props',
    '}: PropsWithChildren<{',
    '  label: string;',
    '  viewTag: number;',
    '}>) => <View testID={label} accessibilityLabel={String(viewTag)} {...props} />;',
  ].join('\n'),
};

const PLAIN_CALLBACK_FILES = {
  ...FILES,
  'index.tsx': [
    "import type { PropsWithChildren } from 'react';",
    "import React from 'react';",
    "import { Wrap } from './Wrap';",
    'export function VirtualDetector({',
    '  label,',
    '  children,',
    '}: PropsWithChildren<{ label: string }>) {',
    '  const handleRef = (_node: unknown) => {};',
    '  return (',
    '    <Wrap ref={handleRef} label={label} viewTag={-1}>',
    '      {children}',
    '    </Wrap>',
    '  );',
    '}',
  ].join('\n'),
};

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'VirtualDetector local useCallback ref (%s)',
  target => {
    afterEach(() => {
      unmount(ROOT_TAG);
      fabric.reset();
    });

    it('ports VirtualDetector and typechecks cleanly', () => {
      const result = portSource(
        `virtual-detector-attach/${target}`,
        FILES,
        target,
      );
      expect(statusOf(result, 'VirtualDetector')).toBe('ported');
      expect(typecheckPort(result.outDir, target)).toEqual([]);
    });

    it('attaches, updates, and detaches against a real wrapper', async () => {
      const result = portSource(
        `virtual-detector-attach/${target}`,
        FILES,
        target,
      );
      expect(statusOf(result, 'VirtualDetector')).toBe('ported');
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const mod = (await import(
        /* @vite-ignore */ join(result.outDir, entry)
      )) as { VirtualDetector: Component };

      const label = ref('first');
      const mounted = ref(true);
      const events: Array<{ tag: number; node: unknown }> = [];
      const onTag = (tag: number, node: unknown) => {
        events.push({ tag, node });
      };

      const Host = defineComponent(
        () => () =>
          mounted.value
            ? h(mod.VirtualDetector, { label: label.value, onTag })
            : null,
      );

      mount(ROOT_TAG, { render: (): VNode => h(Host) });
      await nextTick();
      await tick();

      const [view] = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'first',
      );
      expect(view).toBeDefined();
      const handle = findNodeHandle(view?.handle as never);
      expect(typeof handle).toBe('number');
      expect(events.some(event => event.tag === handle)).toBe(true);

      label.value = 'second';
      await nextTick();
      await tick();

      const [updated] = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'second',
      );
      expect(updated).toBeDefined();
      expect(updated?.handle).toBe(view?.handle);
      expect(updated?.props.accessibilityLabel).toBe(String(handle));

      mounted.value = false;
      await nextTick();
      await tick();

      expect(events.at(-1)).toEqual({ tag: -1, node: null });
    });

    it('refuses a plain non-hook callback ref on a handleless wrapper', () => {
      const result = portSource(
        `virtual-detector-attach-plain/${target}`,
        PLAIN_CALLBACK_FILES,
        target,
      );
      expect(statusOf(result, 'VirtualDetector')).toBe(
        'a ref other than the forwarded one',
      );
    });
  },
);
