import { readFileSync } from 'node:fs';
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
  shallowRef,
  type Component,
} from '@vue/runtime-core';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const source = `
  import * as React from 'react';
  import { useRef, useImperativeHandle } from 'react';
  export function wrap<P>(Content: React.ComponentType<P>, Detector: React.ComponentType, config = {}) {
    const Wrapper = (props: P & { ref?: React.Ref<unknown>; enabled?: boolean }) => {
      const { outer, inner } = Object.keys(props).reduce((res, key) => {
        const allowed = ['enabled'];
        if (allowed.includes(key)) res.outer[key] = props[key];
        else res.inner[key] = props[key];
        return res;
      }, { outer: { ...config }, inner: { enabled: props.enabled } as P });
      const child = useRef<React.ComponentType<P>>(null);
      const detector = useRef<React.ComponentType<P>>(null);
      useImperativeHandle(props.ref, () => {
        const node = detector.current;
        if (child.current && node) {
          child.current.handlerTag = node.handlerTag;
          return child.current;
        }
        return null;
      }, [child, detector]);
      return <Detector {...outer} ref={detector}><Content {...inner} ref={child} /></Detector>;
    };
    return Wrapper;
  }
`;

const targets = [PORT_TARGET.vueSfc, PORT_TARGET.vueTsx];

it.each(targets)(
  'exposes the tagged child while updating props and slots in %s',
  async target => {
    const port = portSource(
      `nested-refs-${target}`,
      { 'index.tsx': source },
      target,
    );
    expect(statusOf(port, 'wrap')).toBe('ported');
    const { wrap } = await import(
      /* @vite-ignore */ join(port.outDir, port.entryOut)
    );
    const child = defineComponent({
      inheritAttrs: false,
      setup(_, ctx) {
        ctx.expose({ read: () => ctx.attrs.label });
        return () =>
          h(
            'text',
            { testID: String(ctx.attrs.enabled) },
            ctx.slots.default?.(),
          );
      },
    });
    const detector = defineComponent({
      inheritAttrs: false,
      setup(_, ctx) {
        ctx.expose({ handlerTag: 41 });
        return () => h('view', { testID: ctx.attrs.id }, ctx.slots.default?.());
      },
    });
    const Wrapped: Component = wrap(child, detector, { id: 'outer' });
    const handle = shallowRef<{ handlerTag: number; read(): string } | null>(
      null,
    );
    const enabled = ref(false);
    const app = defineComponent({
      setup: () => () =>
        h(
          Wrapped,
          {
            ref: handle,
            enabled: enabled.value,
            label: enabled.value ? 'on' : 'off',
          },
          () => (enabled.value ? 'second' : 'first'),
        ),
    });
    const live = createLiveTree(installRecordingFabric());
    const find = (id: string) =>
      live.findLive(live.appRoot(), node => node.props.testID === id);
    const root = 90_859;
    mount(root, app);
    try {
      await nextTick();
      const first = handle.value;
      expect(first?.handlerTag).toBe(41);
      expect(first?.read()).toBe('off');
      expect(find('outer')).toBeDefined();
      expect(find('false')).toBeDefined();
      expect(live.texts(live.appRoot())).toEqual(['first']);
      enabled.value = true;
      await nextTick();
      expect(handle.value).toBe(first);
      expect(first?.read()).toBe('on');
      expect(find('true')).toBeDefined();
      expect(live.texts(live.appRoot())).toEqual(['second']);
    } finally {
      unmount(root);
    }
    expect(handle.value).toBeNull();
  },
);

it.each(targets)(
  'refuses direct props reducers that skip children in %s',
  target => {
    const code = source.replace(
      'const allowed',
      "if (key === 'children') return res; const allowed",
    );
    const port = portSource(
      `nested-drop-${target}`,
      { 'index.tsx': code },
      target,
    );
    expect(statusOf(port, 'wrap')).toContain('unsupported JSX children');
  },
);

it.each(targets)(
  'constrains identifier props generics and leaves qualified prop types untouched in %s',
  target => {
    const qualified = source
      .replace(
        'export function wrap<P>(Content: React.ComponentType<P>,',
        'namespace Ns { export type Props = { label?: string }; }\n  export function wrap<Props>(Content: React.ComponentType<Ns.Props>,',
      )
      .replace(
        'props: P & { ref?: React.Ref<unknown>; enabled?: boolean }',
        'props: Ns.Props & { ref?: React.Ref<unknown>; enabled?: boolean }',
      )
      .replace(
        'inner: { enabled: props.enabled } as P',
        'inner: { enabled: props.enabled } as Ns.Props',
      )
      .replaceAll(
        'useRef<React.ComponentType<P>>(null)',
        'useRef<React.ComponentType<Ns.Props>>(null)',
      );
    const idPort = portSource(
      `nested-id-${target}`,
      { 'index.tsx': source },
      target,
    );
    expect(statusOf(idPort, 'wrap')).toBe('ported');
    expect(readFileSync(join(idPort.outDir, idPort.entryOut), 'utf8')).toMatch(
      /function wrap<P extends object>/,
    );

    const qPort = portSource(
      `nested-qual-${target}`,
      { 'index.tsx': qualified },
      target,
    );
    expect(statusOf(qPort, 'wrap')).toBe('ported');
    expect(readFileSync(join(qPort.outDir, qPort.entryOut), 'utf8')).toMatch(
      /function wrap<Props>\(/,
    );
  },
);

it.each(targets)(
  'preserves wrapper props type on defineComponent in %s',
  target => {
    const port = portSource(
      `nested-typed-${target}`,
      { 'index.tsx': source },
      target,
    );
    expect(statusOf(port, 'wrap')).toBe('ported');
    const emitted = readFileSync(join(port.outDir, port.entryOut), 'utf8');
    expect(emitted).toContain('defineComponent((');
    expect(emitted).toContain('inheritAttrs: false');
    expect(emitted).toMatch(/defineComponent\(\(\w+: P & \{/);
  },
);
