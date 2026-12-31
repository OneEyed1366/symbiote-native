// Cast forwarded refs and local sibling refs port cleanly; unforwardable child refs stay refused
import { defineComponent, h, nextTick, shallowRef } from '@vue/runtime-core';
import type {
  Component,
  ComponentPublicInstance,
  VNode,
} from '@vue/runtime-core';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { componentOf, isSymbioteNode } from '@symbiote-native/engine';
import type { ISymbioteNode } from '@symbiote-native/engine';
import { mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { castNativeRef } from './cast-native-ref.fixture';
import { PORT_STATUS } from './ledger';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: (viewName: string) => viewName,
}));

const ROOT_TAG = 90_891;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

const ALL_NON_REACT = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
] as const;

const ROOT_ONLY = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.angular,
] as const;

function rootCastSource(refExpr: string): Record<string, string> {
  return {
    'index.tsx': [
      "import * as React from 'react';",
      "import { View } from 'react-native';",
      'export type IProps = { ref?: React.Ref<View>; testID?: string };',
      'export const Box = ({ ref, ...rest }: IProps) => (',
      `  <View {...rest} ref={${refExpr}} />`,
      ');',
    ].join('\n'),
  };
}

describe('a forwarded ref with a TS cast on the root element', () => {
  it.each(ALL_NON_REACT)(
    'ports a cast forwarded ref on the root in %s',
    target => {
      const ported = portSource(
        `root-cast-ref/${target}`,
        rootCastSource('ref as React.Ref<View>'),
        target,
      );
      expect(statusOf(ported, 'Box')).toBe(PORT_STATUS.ported);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it.each(ALL_NON_REACT)(
    'ports a cast combined with nullish fallback in %s',
    target => {
      const ported = portSource(
        `root-cast-nullish-ref/${target}`,
        rootCastSource('(ref ?? null) as React.Ref<View>'),
        target,
      );
      expect(statusOf(ported, 'Box')).toBe(PORT_STATUS.ported);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );
});

describe('a forwarded native ref with a TS cast below the root', () => {
  it.each([PORT_TARGET.solid, PORT_TARGET.svelte])(
    'ports in %s without refusing the cast expression',
    target => {
      const ported = portSource(
        `cast-native-below-root/${target}`,
        castNativeRef(),
        target,
      );
      expect(statusOf(ported, 'Pressable')).toBe(PORT_STATUS.ported);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );
});

describe('a forwarded ref alongside an independent local useRef', () => {
  const rootForwardedWithLocalChild: Record<string, string> = {
    'index.tsx': [
      "import * as React from 'react';",
      "import { Text, View } from 'react-native';",
      'export const Box = React.forwardRef((props: { label?: string }, ref: React.Ref<View>) => {',
      '  const innerRef = React.useRef<Text | null>(null);',
      '  React.useEffect(() => {',
      "    innerRef.current?.setNativeProps({ testID: 'inner-local' });",
      '  }, []);',
      '  return (',
      '    <View ref={ref}>',
      '      <Text ref={innerRef}>{props.label}</Text>',
      '    </View>',
      '  );',
      '});',
    ].join('\n'),
  };

  it.each(ROOT_ONLY)(
    'keeps the root forwarded ref when a child holds a separate local ref in %s',
    target => {
      const ported = portSource(
        `root-ref-local-child/${target}`,
        rootForwardedWithLocalChild,
        target,
      );
      expect(statusOf(ported, 'Box')).toBe(PORT_STATUS.ported);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'attaches both the root forwarded ref and local child ref at runtime in %s',
    async target => {
      const ported = portSource(
        `root-ref-local-child-live/${target}`,
        rootForwardedWithLocalChild,
        target,
      );
      expect(statusOf(ported, 'Box')).toBe(PORT_STATUS.ported);
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { Box: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      const instance = shallowRef<ComponentPublicInstance | null>(null);
      fabric.reset();

      mount(ROOT_TAG, {
        render: (): VNode => h(port.Box, { ref: instance, label: 'hi' }),
      });
      await tick();
      const rootEl: unknown = instance.value?.$el;
      const innerMarked = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'inner-local',
      );
      unmount(ROOT_TAG);

      expect(isSymbioteNode(rootEl) ? componentOf(rootEl) : typeof rootEl).toBe(
        'RCTView',
      );
      expect(innerMarked.map(node => node.viewName)).toEqual(['RCTText']);
    },
  );

  const localRootWithForwardedChild: Record<string, string> = {
    'index.tsx': [
      "import * as React from 'react';",
      "import { Text, View } from 'react-native';",
      'export const Box = React.forwardRef((props: { label?: string }, ref: React.Ref<Text>) => {',
      '  const containerRef = React.useRef<View | null>(null);',
      '  React.useEffect(() => {',
      "    containerRef.current?.setNativeProps({ testID: 'outer-local' });",
      '  }, []);',
      '  return (',
      '    <View ref={containerRef}>',
      '      <Text ref={ref}>{props.label}</Text>',
      '    </View>',
      '  );',
      '});',
    ].join('\n'),
  };

  it.each(ROOT_ONLY)(
    'hands out the child forwarded ref when the root holds a separate local ref in %s',
    target => {
      const ported = portSource(
        `local-root-forwarded-child/${target}`,
        localRootWithForwardedChild,
        target,
      );
      expect(statusOf(ported, 'Box')).toBe(PORT_STATUS.ported);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'targets the child node from parent ref and root node from local ref at runtime in %s',
    async target => {
      const ported = portSource(
        `local-root-forwarded-child-live/${target}`,
        localRootWithForwardedChild,
        target,
      );
      expect(statusOf(ported, 'Box')).toBe(PORT_STATUS.ported);
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { Box: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      const instance = shallowRef<
        (ComponentPublicInstance & Pick<ISymbioteNode, 'setNativeProps'>) | null
      >(null);
      fabric.reset();

      mount(ROOT_TAG, {
        render: (): VNode => h(port.Box, { ref: instance, label: 'hi' }),
      });
      await tick();
      instance.value?.setNativeProps({ testID: 'forwarded-child' });
      await nextTick();
      const outerMarked = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'outer-local',
      );
      const childMarked = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'forwarded-child',
      );
      unmount(ROOT_TAG);

      expect(outerMarked.map(node => node.viewName)).toEqual(['RCTView']);
      expect(childMarked.map(node => node.viewName)).toEqual(['RCTText']);
    },
  );

  it.each(ROOT_ONLY)(
    'still refuses an unknown non-local ref alongside a forwarded ref in %s',
    target => {
      const ported = portSource(
        `unknown-sibling-ref/${target}`,
        {
          'index.tsx': [
            "import * as React from 'react';",
            "import { Text, View } from 'react-native';",
            'declare const otherRef: React.Ref<Text>;',
            'export const Box = React.forwardRef((props: { label?: string }, ref: React.Ref<View>) => (',
            '  <View ref={ref}><Text ref={otherRef}>{props.label}</Text></View>',
            '));',
          ].join('\n'),
        },
        target,
      );
      expect(statusOf(ported, 'Box')).not.toBe(PORT_STATUS.ported);
    },
  );
});

describe('a forwarded ref to a unique nested component prop below the root', () => {
  const wave2ScrollView = (): Record<string, string> => {
    const dir = join(
      import.meta.dirname,
      '../../node_modules/react-native-keyboard-controller/src/components/ScrollViewWithBottomPadding',
    );
    return {
      'styles.ts': readFileSync(join(dir, 'styles.ts'), 'utf8'),
      'bindings.ts': [
        "import type { ViewProps } from 'react-native';",
        "import { View } from 'react-native';",
        'export const ClippingScrollView = View as React.ComponentType<ViewProps & { applyWorkaroundForContentInsetHitTestBug?: boolean }>;',
      ].join('\n'),
      'reanimated.ts':
        "export { useAnimatedProps, useAnimatedReaction, useDerivedValue } from 'react-native-reanimated';\n",
      'index.tsx': readFileSync(join(dir, 'index.tsx'), 'utf8')
        .replace('../../bindings', './bindings')
        .replace('../../reanimated', './reanimated'),
    };
  };

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'ports Wave2 ScrollViewWithBottomPadding without refusing its nested ref in %s',
    target => {
      const ported = portSource(
        `wave2-scrollview-bottom-padding/${target}`,
        wave2ScrollView(),
        target,
      );
      expect(statusOf(ported, 'ScrollViewWithBottomPadding')).toBe(
        PORT_STATUS.ported,
      );
    },
  );

  const nestedPropRefSource: Record<string, string> = {
    'index.tsx': [
      "import * as React from 'react';",
      "import { View } from 'react-native';",
      'type INestedProps = { testID?: string; children?: React.ReactNode };',
      'type INestedView = React.ForwardRefExoticComponent<INestedProps & React.RefAttributes<View>>;',
      'export const Wrapper = React.forwardRef<View, { ScrollViewComponent: INestedView; children?: React.ReactNode }>(',
      '  ({ ScrollViewComponent, children }, ref) => (',
      '    <View testID="outer">',
      '      <ScrollViewComponent ref={ref} testID="inner">{children}</ScrollViewComponent>',
      '    </View>',
      '  ),',
      ');',
    ].join('\n'),
  };

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'forwards to the nested component prop and preserves cleanup on unmount in %s',
    async target => {
      const ported = portSource(
        `nested-prop-ref-live/${target}`,
        nestedPropRefSource,
        target,
      );
      expect(statusOf(ported, 'Wrapper')).toBe(PORT_STATUS.ported);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
      const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
      const port: { Wrapper: Component } = await import(
        /* @vite-ignore */ join(ported.outDir, entry)
      );
      const View = defineComponent(() => () => h('view'));
      const instance = shallowRef<
        (ComponentPublicInstance & Pick<ISymbioteNode, 'setNativeProps'>) | null
      >(null);
      fabric.reset();

      mount(ROOT_TAG, {
        render: (): VNode =>
          h(port.Wrapper, { ref: instance, ScrollViewComponent: View }),
      });
      await tick();
      const handle = instance.value;
      expect(handle).toBeTruthy();
      handle?.setNativeProps({ testID: 'forwarded-nested' });
      await nextTick();
      const outer = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'outer',
      );
      const nested = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'forwarded-nested',
      );

      expect(outer.map(node => node.viewName)).toEqual(['RCTView']);
      expect(nested.map(node => node.viewName)).toEqual(['RCTView']);

      const [child] = nested;
      if (!child) throw new Error('missing nested view');
      const writes = vi.spyOn(child.handle, 'setNativeProps');
      unmount(ROOT_TAG);
      expect(instance.value).toBeNull();
      handle?.setNativeProps({ testID: 'stale-after-unmount' });
      await tick();
      expect(writes).not.toHaveBeenCalled();
      writes.mockRestore();
      expect(
        live.findAllLive(live.appRoot(), () => true).map(node => node.viewName),
      ).toEqual(['#surface']);
    },
  );
});
