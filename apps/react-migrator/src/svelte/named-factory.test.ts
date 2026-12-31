import { join } from 'node:path';
import { mount, unmount } from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect, it, vi } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

it('renders the loaded glyph and releases the named text ref', async () => {
  const port = portSource(
    'svelte-named-factory',
    {
      'index.tsx': `
    import React, { forwardRef, type Ref, useEffect } from 'react';
    import { Text, type TextProps } from 'react-native';
    type Props = TextProps & { name: string; innerRef?: Ref<Text> };
    export function makeGlyph(load: () => Promise<void>, lookup: (name: string) => string) {
      const Glyph = ({ name, innerRef, children, ...rest }: Props) => {
        const [ready, setReady] = React.useState(false);
        const text = ready ? lookup(name) : 'loading';
        useEffect(() => { load().then(() => setReady(true)); }, []);
        return <Text ref={innerRef} {...rest}>{text}{children}</Text>;
      };
      const Wrapper = forwardRef<Text, Props>((props, ref) => <Glyph innerRef={ref} {...props} />);
      return Object.assign(Wrapper, { lookup });
    }
  `,
    },
    PORT_TARGET.svelte,
  );
  expect(statusOf(port, 'makeGlyph')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
  const { makeGlyph } = await import(
    /* @vite-ignore */ join(port.outDir, port.entryOut)
  );
  let finish = () => {};
  const pending = new Promise<void>(resolve => {
    finish = resolve;
  });
  const Glyph = makeGlyph(
    () => pending,
    (name: string) => name.toUpperCase(),
  );
  expect(Glyph.lookup('a')).toBe('A');
  const live = createLiveTree(installRecordingFabric());
  const innerRef = vi.fn();
  const root = 90_884;
  mount(root, Glyph, { name: 'b', testID: 'glyph', innerRef });
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(live.texts(live.appRoot())).toEqual(['loading']);
    const glyph = () =>
      live.findLive(live.appRoot(), node => node.props.testID === 'glyph');
    const first = glyph();
    expect(first).toBeDefined();
    finish();
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(live.texts(live.appRoot())).toEqual(['B']);
    expect(glyph()?.handle).toBe(first?.handle);
    expect(innerRef.mock.calls).toEqual([[first?.handle]]);
  } finally {
    unmount(root);
  }
  expect(innerRef).toHaveBeenLastCalledWith(null);
});
