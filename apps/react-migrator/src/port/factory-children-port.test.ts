import { join } from 'node:path';
import {
  defineComponent,
  h,
  nextTick,
  ref,
  type Component,
} from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const child = '<Content {...childProps} ref={ref} />';
const source = `
  import React from 'react';
  type Props = { ref?: unknown; testID: string; enabled: boolean };
  export function wrap(Content: React.ComponentType<{ testID: string }>, Detector: React.ComponentType<{ enabled: boolean }>) {
    const Wrapper = (props: Props) => {
      const { ref, enabled, ...childProps } = props;
      return <Detector enabled={enabled}>
        ${child}
      </Detector>;
    };
    Wrapper.displayName = 'Wrapper';
    return Wrapper;
  }
`;

it('keeps generic props split by a reducer assignable to the wrapped component', () => {
  const code = `
    import React from 'react';
    export function wrap<P = unknown>(Content: React.ComponentType<P>, Detector: React.ComponentType) {
      const Wrapper = (props: P & { ref?: unknown; enabled: boolean }) => {
        const { ref, ...rest } = props;
        const { childProps } = Object.keys(rest).reduce((result, key) => {
          Object.assign(result.childProps, { [key]: Reflect.get(props, key) });
          return result;
        }, { childProps: {} as P });
        return <Detector>${child}</Detector>;
      };
      return Wrapper;
    }
  `;
  const port = portSource('factory-slot-generic', { 'index.tsx': code });
  expect(statusOf(port, 'wrap')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
});

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'updates the wrapped component inside the detector and forwards its slot in %s',
  async target => {
    const port = portSource(
      `factory-slot-${target}`,
      { 'index.tsx': source },
      target,
    );
    expect(statusOf(port, 'wrap')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
    const { wrap } = await import(
      /* @vite-ignore */ join(port.outDir, port.entryOut)
    );
    const content = defineComponent({
      inheritAttrs: false,
      setup: (_, ctx) => () => h('text', ctx.attrs, ctx.slots.default?.()),
    });
    const detector = defineComponent({
      inheritAttrs: false,
      setup: (_, ctx) => () =>
        h('view', { testID: String(ctx.attrs.enabled) }, ctx.slots.default?.()),
    });
    const Wrapped: Component = wrap(content, detector);
    const live = createLiveTree(installRecordingFabric());
    const enabled = ref(false);
    const root = 90_854;
    mount(
      root,
      defineComponent({
        setup: () => () =>
          h(
            Wrapped,
            { enabled: enabled.value, testID: enabled.value ? 'on' : 'off' },
            () => (enabled.value ? 'second' : 'first'),
          ),
      }),
    );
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

it.each([
  source.replace('...childProps }', 'children, ...childProps }'),
  source.replace('enabled={enabled}', 'enabled={props.enabled}'),
  source.replace('enabled={enabled}', 'children={other} enabled={enabled}'),
  source.replace(
    'const { ref, enabled, ...childProps } = props;',
    `
    const { ref, enabled, ...rest } = props;
    const { childProps } = Object.keys(rest).reduce(result => result, { childProps: {} });
  `,
  ),
])('refuses a factory that cannot forward its split props safely', code => {
  const port = portSource('factory-slot-split', { 'index.tsx': code });
  expect(statusOf(port, 'wrap')).toContain('JSX children');
});

it.each([
  `${child}${child}`,
  '<Content />',
  '<Content {...unrelated} ref={ref} />',
  '<Content {...childProps} ref={ref} children={other} />',
  '{enabled && <Content {...childProps} />}',
])('refuses ambiguous slot forwarding for %s', replacement => {
  const port = portSource('factory-slot-unsafe', {
    'index.tsx': source.replace(child, replacement),
  });
  expect(statusOf(port, 'wrap')).toContain('JSX children');
});
