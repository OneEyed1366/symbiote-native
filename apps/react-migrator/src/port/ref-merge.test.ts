// A merge of the component's own ref with the forwarded one, where both have to reach one node
import { h, nextTick, shallowRef } from '@vue/runtime-core';
import type {
  Component,
  ComponentPublicInstance,
  VNode,
} from '@vue/runtime-core';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ISymbioteNode } from '@symbiote-native/engine';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_STATUS } from './ledger';
import { MERGED_REF } from './ref-merge.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const ROOT_TAG = 90_780;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);

type IExposed = ComponentPublicInstance & Pick<ISymbioteNode, 'setNativeProps'>;

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'merged refs, in %s',
  target => {
    it('give the component and its parent the same node', async () => {
      // vitest compiles Vue JSX only under a `vue-tsx` folder
      const ported = portSource(`ref-merge/${target}`, MERGED_REF, target);
      expect(statusOf(ported, 'Box')).toBe(PORT_STATUS.ported);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { Box: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      const instance = shallowRef<IExposed | null>(null);
      fabric.reset();

      mount(ROOT_TAG, {
        render: (): VNode => h(port.Box, { ref: instance, label: 'hi' }),
      });
      await nextTick();
      instance.value?.setNativeProps({ testID: 'parent' });
      await nextTick();
      const marked = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'parent',
      );
      unmount(ROOT_TAG);

      expect(marked.map(node => [node.viewName, node.props.nativeID])).toEqual([
        ['RCTText', 'own'],
      ]);
    });
  },
);
