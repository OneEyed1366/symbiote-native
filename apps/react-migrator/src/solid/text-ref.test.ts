import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { createComponent, createSignal, type Component } from 'solid-js';
import { flushScheduledCommits, mount, unmount } from '@symbiote-native/solid';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { afterAll, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { portPackage, PORT_TARGET } from '../port/port-package';
import { statusOf } from '../port/rules-harness';

const ports = join(import.meta.dirname, '../../.ports');
mkdirSync(ports, { recursive: true });
const scratch = mkdtempSync(join(ports, 'solid-text-ref-'));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));
const fabric = installRecordingFabric();
const target = PORT_TARGET.solid;

function textPackage(extra = '') {
  const root = mkdtempSync(join(scratch, 'case-'));
  const source = join(root, 'in');
  mkdirSync(source);
  writeFileSync(
    join(source, 'index.tsx'),
    `
    import * as React from 'react';
    import { useMemo, useRef } from 'react';
    import type { ComponentRef, ReactNode, Ref } from 'react';
    import { Text as RNText, View } from 'react-native';
    import type { TextProps as RNTextProps } from 'react-native';

    type TextProps = RNTextProps & {
      ref?: Ref<ComponentRef<typeof RNText> | null>;
    };
    type RNGHTextRef = Ref<ComponentRef<typeof RNText> | null> & {
      rngh?: boolean;
    };

    const Wrapper = ({ children }: { children: ReactNode }) => (
      <View testID="wrapper">{children}</View>
    );

    export const LegacyText = (props: TextProps) => {
      const { onPress, onLongPress, ref, ...rest } = props;
      const textRef = useRef<ComponentRef<typeof RNText> | null>(null);

      const refHandler = useMemo(() => {
        const handler: RNGHTextRef = (
          node: ComponentRef<typeof RNText> | null,
        ) => {
          textRef.current = node;
          if (!ref) {
            return;
          }
          if (typeof ref === 'function') {
            ref(node);
          } else {
            ref.current = node;
          }
        };

        handler.rngh = true;

        return handler;
      }, [ref]);

      return onPress || onLongPress ? (
        <Wrapper>
          <RNText
            onPress={onPress}
            onLongPress={onLongPress}
            ref={refHandler}
            {...rest}
          />
        </Wrapper>
      ) : (
        <RNText ref={refHandler} {...rest} />
      );
    };
    ${extra}
    `,
  );
  return portPackage(source, join(root, 'out'), target);
}

it('preserves and updates custom enumerable fields on bindHostRefProp', async () => {
  const result = textPackage();
  const runtime: {
    bindHostRefProp: (
      read: () => ((node: object | null) => unknown) | undefined,
    ) => ((node: object | null) => void) & { rngh?: boolean; other?: boolean };
  } = await import(/* @vite-ignore */ join(result.outDir, 'host-ref-prop.ts'));
  const taggedFirst = Object.assign((_node: object | null) => {}, {
    rngh: true,
  });
  const taggedSecond = Object.assign((_node: object | null) => {}, {
    other: true,
  });
  const [pickTagged, setPickTagged] = createSignal(false);
  const tagRoot = 91_100;
  let wrapped:
    | (((node: object | null) => void) & { rngh?: boolean; other?: boolean })
    | undefined;
  mount(tagRoot, () => {
    wrapped = runtime.bindHostRefProp(() =>
      pickTagged() ? taggedSecond : taggedFirst,
    );
    return undefined;
  });
  try {
    expect(wrapped?.rngh).toBe(true);
    expect(wrapped?.other).toBeUndefined();
    setPickTagged(true);
    expect(wrapped?.rngh).toBeUndefined();
    expect(wrapped?.other).toBe(true);
  } finally {
    unmount(tagRoot);
  }
});

it('ports LegacyText memoized callback ref through unwrapped and wrapped branches', async () => {
  const result = textPackage();
  expect(statusOf(result, 'LegacyText')).toBe('ported');

  type IRefValue =
    { current: object | null } | ((node: object | null) => void) | undefined;
  type ILegacyTextProps = {
    testID?: string;
    onPress?: () => void;
    onLongPress?: () => void;
    ref?: IRefValue;
    children?: string;
  };
  const port: {
    LegacyText: Component<ILegacyTextProps>;
  } = await import(/* @vite-ignore */ join(result.outDir, 'index.tsx'));

  // Unwrapped branch: external callback replacement and unmount cleanup
  const seenA: Array<object | null> = [];
  const seenB: Array<object | null> = [];
  const cbA = (node: object | null) => {
    seenA.push(node);
  };
  const cbB = (node: object | null) => {
    seenB.push(node);
  };
  const [pickSecond, setPickSecond] = createSignal(false);
  const unwrappedRoot = 91_101;
  fabric.reset();
  mount(unwrappedRoot, () =>
    createComponent(port.LegacyText, {
      testID: 'plain-text',
      get ref() {
        return pickSecond() ? cbB : cbA;
      },
      children: 'hello',
    }),
  );
  let mountedNode: object | undefined;
  try {
    flushScheduledCommits();
    const textNode = fabric.find(node => node.props.testID === 'plain-text');
    expect(textNode).toBeDefined();
    mountedNode = textNode?.handle;
    expect(seenA).toEqual([mountedNode]);
    expect(seenB).toEqual([]);

    setPickSecond(true);
    flushScheduledCommits();
    expect(seenA).toEqual([mountedNode, null]);
    expect(seenB).toEqual([mountedNode]);
  } finally {
    unmount(unwrappedRoot);
  }
  expect(seenB).toEqual([mountedNode, null]);

  // Wrapped branch: external callback replacement, unmount cleanup, and rngh preserved
  const wrappedA: Array<object | null> = [];
  const wrappedB: Array<object | null> = [];
  const wCbA = (node: object | null) => {
    wrappedA.push(node);
  };
  const wCbB = (node: object | null) => {
    wrappedB.push(node);
  };
  const [pickWrappedB, setPickWrappedB] = createSignal(false);
  const wrappedRoot = 91_102;
  fabric.reset();
  mount(wrappedRoot, () =>
    createComponent(port.LegacyText, {
      testID: 'wrapped-text',
      onPress: () => {},
      get ref() {
        return pickWrappedB() ? wCbB : wCbA;
      },
      children: 'press me',
    }),
  );
  let wrappedNode: object | undefined;
  try {
    flushScheduledCommits();
    const textNode = fabric.find(node => node.props.testID === 'wrapped-text');
    expect(textNode).toBeDefined();
    const emitted = readFileSync(join(result.outDir, 'index.tsx'), 'utf8');
    expect(emitted).toMatch(/handler\.rngh = true;/);
    expect(emitted).toMatch(
      /ref=\{bindHostRefProp\(\(\) => refHandler\(\)\)\}/,
    );
    wrappedNode = textNode?.handle;
    expect(wrappedA).toEqual([wrappedNode]);
    expect(wrappedB).toEqual([]);

    setPickWrappedB(true);
    flushScheduledCommits();
    expect(wrappedA).toEqual([wrappedNode, null]);
    expect(wrappedB).toEqual([wrappedNode]);
  } finally {
    unmount(wrappedRoot);
  }
  expect(wrappedB).toEqual([wrappedNode, null]);

  // External object ref in wrapped branch: populate and clear on unmount
  const firstBox: { current: object | null } = { current: null };
  const secondBox: { current: object | null } = { current: null };
  const [pickSecondBox, setPickSecondBox] = createSignal(false);
  const boxRoot = 91_103;
  fabric.reset();
  mount(boxRoot, () =>
    createComponent(port.LegacyText, {
      testID: 'obj-text',
      onLongPress: () => {},
      get ref() {
        return pickSecondBox() ? secondBox : firstBox;
      },
      children: 'hold',
    }),
  );
  try {
    flushScheduledCommits();
    const textNode = fabric.find(node => node.props.testID === 'obj-text');
    expect(textNode).toBeDefined();
    expect(firstBox.current).toBe(textNode?.handle);
    expect(secondBox.current).toBeNull();

    setPickSecondBox(true);
    flushScheduledCommits();
    expect(firstBox.current).toBeNull();
    expect(secondBox.current).toBe(textNode?.handle);
  } finally {
    unmount(boxRoot);
  }
  expect(secondBox.current).toBeNull();
});

it('still refuses an arbitrary local object ref on a host text element', () => {
  const result = textPackage(`
    export const BadText = () => {
      const local = {};
      return <RNText ref={local as any} />;
    };
  `);
  expect(statusOf(result, 'BadText')).toBe(
    'a ref other than the forwarded one',
  );
});
