// A Solid port runs its body once, so what React derives each render has to follow by itself
import { createComponent, type JSX } from 'solid-js';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/solid';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { FOLLOWS } from '../port/body-derived.fixture';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

type IPort = { Parent: () => JSX.Element; seen: string[] };

const ROOT_TAG = 90_671;
const fabric = installRecordingFabric();
const ported = portSource(
  'body-derived-follows-solid',
  FOLLOWS,
  PORT_TARGET.solid,
);
// A Solid port of a `.tsx` entry stays one, JSX and all
const port: IPort = await import(
  /* @vite-ignore */ join(ported.outDir, 'index.tsx')
);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));
const hintOf = (testID: string) =>
  fabric.find(node => node.props.testID === testID)?.props.accessibilityHint;

describe('a derived value in a Solid port, at run time', () => {
  afterEach(() => unmount(ROOT_TAG));

  it('runs and cleans up the effect of a component returned through a factory', async () => {
    const output = portSource(
      'solid-factory-effect-lifecycle',
      {
        'index.tsx': `
        import { View } from 'react-native';
        import { useEffect } from 'react';
        export const lifecycle: string[] = [];
        function makeBox(label: string) {
          const Box = () => {
            useEffect(() => {
              lifecycle.push(label);
              return () => { lifecycle.push('cleanup'); };
            }, []);
            return <View testID="factory-box" accessibilityHint={label} />;
          };
          return () => <Box />;
        }
        export const Parent = makeBox('captured');`,
      },
      PORT_TARGET.solid,
    );
    expect(output.entryOut).toBe('index.tsx');
    const {
      Parent,
      lifecycle,
    }: { Parent: () => JSX.Element; lifecycle: string[] } = await import(
      /* @vite-ignore */ join(output.outDir, output.entryOut)
    );
    mount(ROOT_TAG, Parent);
    await tick();
    expect(hintOf('factory-box')).toBe('captured');
    expect(lifecycle).toEqual(['captured']);

    unmount(ROOT_TAG);
    expect(lifecycle).toEqual(['captured', 'cleanup']);
  });

  it('updates a factory component value derived from state after mount', async () => {
    const output = portSource(
      'solid-factory-derived',
      {
        'index.tsx': `
      import React, { useEffect } from 'react';
      import { Text } from 'react-native';
      function makeGlyph() {
        const Glyph = ({ name }: { name: string }) => {
          const [loaded, setLoaded] = React.useState(false);
          const glyph = loaded && name ? name.toUpperCase() : '';
          useEffect(() => { setLoaded(true); }, []);
          return <Text testID="derived-glyph" accessibilityHint={glyph}>{glyph}</Text>;
        };
        return () => <Glyph name="star" />;
      }
      export const Parent = makeGlyph();
    `,
      },
      PORT_TARGET.solid,
    );
    const { Parent } = await import(
      /* @vite-ignore */ join(output.outDir, output.entryOut)
    );
    mount(ROOT_TAG, Parent);
    await tick();
    expect(hintOf('derived-glyph')).toBe('STAR');
  });

  it('hands native nodes through ref props and clears the refs on unmount', async () => {
    const output = portSource(
      'solid-native-ref-prop',
      {
        'index.tsx': `
        import { Text, View } from 'react-native';
        type IRefObject = { current: object | null };
        type IProps = { testID: string; innerRef: IRefObject | ((node: object | null) => void) };
        export const seen: (object | null)[] = [];
        export const target: IRefObject = { current: null };
        function Caption({ innerRef, testID }: IProps) {
          return <Text ref={innerRef} testID={testID} />;
        }
        export function Parent() {
          return <View>
            <Caption testID="ref-caption" innerRef={node => { seen.push(node); }} />
            <Caption testID="ref-object" innerRef={target} />
          </View>;
        }`,
      },
      PORT_TARGET.solid,
    );
    expect(output.entries.find(entry => entry.name === 'Caption')?.status).toBe(
      'ported',
    );
    const {
      Parent,
      seen,
      target,
    }: {
      Parent: () => JSX.Element;
      seen: (object | null)[];
      target: { current: object | null };
    } = await import(/* @vite-ignore */ join(output.outDir, output.entryOut));
    mount(ROOT_TAG, Parent);
    await tick();
    const caption = fabric.find(node => node.props.testID === 'ref-caption');
    const objectTarget = fabric.find(
      node => node.props.testID === 'ref-object',
    );
    expect(caption).toBeDefined();
    expect(seen).toEqual([caption?.handle]);
    expect(target.current).toBe(objectTarget?.handle);

    unmount(ROOT_TAG);
    expect(seen).toEqual([caption?.handle, null]);
    expect(target.current).toBeNull();
  });

  it('forwards a factory component ref to the host and runs its cleanup', async () => {
    const output = portSource(
      'solid-factory-named-ref',
      {
        'index.tsx': `
        import { Text } from 'react-native';
        import { forwardRef, type Ref } from 'react';
        type IProps = { label: string };
        function makeCaption() {
          const Caption = ({ label, innerRef }: IProps & { innerRef?: Ref<Text> }) => (
            <Text ref={innerRef} testID="factory-ref" accessibilityHint={label} />
          );
          const Wrapper = forwardRef<Text, IProps>((props, ref) => (
            <Caption innerRef={ref} {...props} />
          ));
          return Object.assign(Wrapper, { fallback: 'none' });
        }
        export const Wrapped = makeCaption();`,
      },
      PORT_TARGET.solid,
    );
    const {
      Wrapped,
    }: {
      Wrapped: (props: {
        label: string;
        ref: (node: object) => () => void;
      }) => JSX.Element;
    } = await import(/* @vite-ignore */ join(output.outDir, output.entryOut));
    const seen: (object | null)[] = [];
    function ref(node: object) {
      seen.push(node);
      return () => {
        seen.push(null);
      };
    }
    mount(ROOT_TAG, () => createComponent(Wrapped, { label: 'caption', ref }));
    await tick();

    const caption = fabric.find(node => node.props.testID === 'factory-ref');
    expect(caption?.props.accessibilityHint).toBe('caption');
    expect(seen).toEqual([caption?.handle]);
    unmount(ROOT_TAG);
    expect(seen).toEqual([caption?.handle, null]);
  });

  it('follows the prop, and the call is made again', async () => {
    mount(ROOT_TAG, port.Parent);
    await tick();
    const parent = fabric.find(node => node.props.testID === 'parent');
    const first = hintOf('A');
    fabric.fireEvent(Object(parent?.instanceHandle), 'topLayout', {});
    await tick();

    expect([first, hintOf('B'), port.seen]).toEqual(['aa', 'bb', ['a', 'b']]);
  });
});
