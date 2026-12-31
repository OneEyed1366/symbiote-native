import { join } from 'node:path';
import { mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import {
  defineComponent,
  h,
  nextTick,
  ref,
  type Component,
} from '@vue/runtime-core';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

function wrapperSource(guard = '') {
  return `
    import React from 'react';
    const NativeWrapperProps = new Set(['enabled']);
    type Props = Record<string, unknown> & { ref?: unknown; testID: string; enabled: boolean };
    export function wrap(Content: React.ComponentType<Props>, Detector: React.ComponentType<{ enabled: boolean }>) {
      const Wrapper = (props: Props) => {
        const { ref, onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER, ...restProps } = props;
        const { gestureHandlerProps, childProps } = Object.keys(restProps).reduce(
          (res, key) => {
            ${guard}
            if (NativeWrapperProps.has(key)) {
              res.gestureHandlerProps[key] = props[key];
            } else {
              res.childProps[key] = props[key];
            }
            return res;
          },
          {
            gestureHandlerProps: {} as Record<string, unknown>,
            childProps: { enabled: props.enabled, hitSlop: props.hitSlop, testID: props.testID } as Props,
          }
        );
        return <Detector enabled={Boolean(gestureHandlerProps.enabled)}>
          <Content {...childProps} ref={ref} />
        </Detector>;
      };
      return Wrapper;
    }
  `;
}

const targets = [PORT_TARGET.vueSfc, PORT_TARGET.vueTsx];

it.each(targets)(
  'updates indexed child props and the wrapped slot in %s',
  async target => {
    const port = portSource(
      `factory-indexed-${target}`,
      { 'index.tsx': wrapperSource() },
      target,
    );
    expect(statusOf(port, 'wrap')).toBe('ported');
    const { wrap } = await import(
      /* @vite-ignore */ join(port.outDir, port.entryOut)
    );
    const content = defineComponent({
      inheritAttrs: false,
      setup: (_, ctx) => () =>
        h('text', { testID: ctx.attrs.label }, ctx.slots.default?.()),
    });
    const detector = defineComponent({
      inheritAttrs: false,
      setup: (_, ctx) => () =>
        h('view', { testID: String(ctx.attrs.enabled) }, ctx.slots.default?.()),
    });
    const Wrapped: Component = wrap(content, detector);
    const enabled = ref(false);
    const app = defineComponent({
      setup: () => () =>
        h(
          Wrapped,
          {
            enabled: enabled.value,
            testID: 'wrapper',
            label: enabled.value ? 'on' : 'off',
          },
          () => (enabled.value ? 'second' : 'first'),
        ),
    });
    const live = createLiveTree(installRecordingFabric());
    const root = 90_855;
    mount(root, app);
    try {
      await nextTick();
      const find = (id: string) =>
        live.findLive(live.appRoot(), node => node.props.testID === id);
      const before = find('off');
      expect(before).toBeDefined();
      expect(find('false')).toBeDefined();
      expect(live.texts(live.appRoot())).toEqual(['first']);
      enabled.value = true;
      await nextTick();
      expect(find('on')?.handle).toBe(before?.handle);
      expect(find('true')).toBeDefined();
      expect(live.texts(live.appRoot())).toEqual(['second']);
    } finally {
      unmount(root);
    }
  },
);

it.each(targets)(
  'refuses an indexed reducer that skips children in %s',
  target => {
    const code = wrapperSource("if (key === 'children') return res;");
    const port = portSource(
      `factory-indexed-drop-${target}`,
      { 'index.tsx': code },
      target,
    );
    expect(statusOf(port, 'wrap')).toContain('unsupported JSX children');
  },
);
