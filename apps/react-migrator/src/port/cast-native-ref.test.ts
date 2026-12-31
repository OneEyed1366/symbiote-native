// General rule: TS on a forwarded ref does not hide the native view it names
import { h, nextTick, shallowRef } from '@vue/runtime-core';
import type {
  Component,
  ComponentPublicInstance,
  VNode,
} from '@vue/runtime-core';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { isSymbioteNode } from '@symbiote-native/engine';
import type { ISymbioteNode } from '@symbiote-native/engine';
import { mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { castNativeRef } from './cast-native-ref.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: (viewName: string) => viewName,
}));

const ROOT_TAG = 90_847;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'a forwarded native ref with a TS cast, in %s',
  target => {
    it('hands the parent the native node and detaches it with the view', async () => {
      // vitest compiles Vue JSX only under a `vue-tsx` folder
      const ported = portSource(
        `cast-native-ref/${target}`,
        castNativeRef(),
        target,
      );
      expect(statusOf(ported, 'Pressable')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { Pressable: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      const instance = shallowRef<
        (ComponentPublicInstance & Pick<ISymbioteNode, 'setNativeProps'>) | null
      >(null);
      fabric.reset();
      mount(ROOT_TAG, {
        render: (): VNode => h(port.Pressable, { ref: instance }),
      });
      await tick();
      instance.value?.setNativeProps({ testID: 'parent' });
      await nextTick();
      const marked = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'parent',
      );
      expect(marked.map(node => node.viewName)).toEqual([
        'RNGestureHandlerButton',
      ]);
      expect(isSymbioteNode(marked[0]?.instanceHandle)).toBe(true);

      unmount(ROOT_TAG);
      instance.value?.setNativeProps({ testID: 'stale' });
      await tick();
      expect(
        live.findAllLive(live.appRoot(), () => true).map(node => node.viewName),
      ).toEqual(['#surface']);
    });

    it('refuses the same cast on an unrelated component', () => {
      const files = castNativeRef(
        'ref as React.Ref<React.ComponentRef<typeof Child>>',
      );
      const ported = portSource(
        `cast-child-ref/${target}`,
        {
          ...files,
          'index.tsx': files['index.tsx']
            ?.replace("import NativeButton from './NativeButton';", '')
            .replaceAll('NativeButton', 'Child'),
          'Child.tsx':
            'export const Child = (props: { label?: string }) => <span>{props.label}</span>;',
        },
        target,
      );
      expect(statusOf(ported, 'Pressable')).toBe(
        'a forwarded ref below the root: no rule yet',
      );
    });
  },
);
