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
import { expect, it, vi } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const files = {
  'index.tsx': `
  import React, { forwardRef, type Ref, useEffect } from 'react';
  import { Text, type TextProps } from 'react-native';
  type Props<K> = TextProps & { name: K; innerRef?: Ref<Text> };
  export type Caption<K> = React.FC<TextProps & { name: K; innerRef?: Ref<Text> } & React.RefAttributes<Text>> & {
    lookup: (key: K) => string;
  };
  export function makeCaption<M extends Record<string, string>>(table: M, cleanup: () => void): Caption<keyof M> {
    const lookup = (key: keyof M): string => table[key];
    const Label = ({ name, innerRef, style, children, ...rest }: Props<keyof M>) => {
      const [ready, setReady] = React.useState(false);
      const title = ready ? lookup(name) : 'pending';
      useEffect(() => { setReady(true); return cleanup; }, []);
      const fields: TextProps = { ...rest, style: [{ fontWeight: 'normal' }, style] };
      return <Text ref={innerRef} accessibilityLabel={title} {...fields}>{title}{children}</Text>;
    };
    const Wrapper = forwardRef<Text, Props<keyof M>>((props, ref) => <Label innerRef={ref} {...props} />);
    Wrapper.displayName = 'Caption';
    const result = Object.assign(Wrapper, { lookup });
    return result;
  }
`,
};

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'reveals an initially empty glyph in %s',
  async target => {
    const source = files['index.tsx'].replace("'pending'", "''");
    const port = portSource(
      `empty-glyph-${target}`,
      { 'index.tsx': source },
      target,
    );
    const { makeCaption } = await import(
      /* @vite-ignore */ join(port.outDir, port.entryOut)
    );
    const Caption: Component = makeCaption({ a: 'visible' }, vi.fn());
    const live = createLiveTree(installRecordingFabric());
    const root = 90_887;
    mount(
      root,
      defineComponent({ setup: () => () => h(Caption, { name: 'a' }) }),
    );
    try {
      await nextTick();
      expect(live.texts(live.appRoot()).join('')).toBe('visible');
    } finally {
      unmount(root);
    }
  },
);

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'preserves a nested factory in %s',
  async target => {
    const port = portSource(`named-factory-${target}`, files, target);
    expect(statusOf(port, 'makeCaption')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
    const { makeCaption } = await import(
      /* @vite-ignore */ join(port.outDir, port.entryOut)
    );
    const cleanup = vi.fn();
    const Caption: Component & { lookup(key: string): string } = makeCaption(
      { a: 'one', b: 'two' },
      cleanup,
    );
    expect(Caption.lookup('b')).toBe('two');
    const fabric = installRecordingFabric();
    const live = createLiveTree(fabric);
    const name = ref('a');
    const innerRef = vi.fn();
    const root = 90_883;
    mount(
      root,
      defineComponent({
        setup: () => () =>
          h(
            Caption,
            { name: name.value, innerRef, testID: 'label' },
            () => '!',
          ),
      }),
    );
    try {
      await nextTick();
      const label = () =>
        live.findLive(live.appRoot(), node => node.props.testID === 'label');
      const first = label();
      expect(first?.props.accessibilityLabel).toBe('one');
      expect(innerRef).toHaveBeenCalledWith(first?.handle);
      name.value = 'b';
      await nextTick();
      expect(label()?.props.accessibilityLabel).toBe('two');
      expect(live.texts(live.appRoot()).join('')).toBe('two!');
      expect(label()?.handle).toBe(first?.handle);
      expect(cleanup).not.toHaveBeenCalled();
    } finally {
      unmount(root);
    }
    expect(innerRef).toHaveBeenLastCalledWith(null);
    expect(cleanup).toHaveBeenCalledOnce();
  },
);
