import {
  defineComponent,
  h,
  nextTick,
  ref,
  shallowRef,
} from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { describe, expect, it } from 'vitest';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { hostInstance, mount, unmount } from '@symbiote-native/vue';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const fabric = installRecordingFabric();
const root = 90_969;
const source = `
import * as React from 'react';
import { useRef } from 'react';
import { View } from 'react-native';
const Animated = { createAnimatedComponent: <T,>(view: T) => view };
type KeyboardControllerProps = { testID?: string };
const KeyboardControllerView = ({ testID }: KeyboardControllerProps) => <View testID={testID} />;
const KeyboardControllerViewAnimated = Animated.createAnimatedComponent(
  Animated.createAnimatedComponent(KeyboardControllerView),
);
export function KeyboardProvider({ register, testID }: { register: (box: unknown) => void; testID: string }) {
  const viewRef = useRef<React.Component<KeyboardControllerProps>>(null);
  register(viewRef);
  return <KeyboardControllerViewAnimated ref={viewRef} testID={testID} />;
}
const LegacyRawButton = (props: { testID?: string }) => <View {...props} />;
type BaseButtonWithRefProps = { innerRef?: React.Ref<View>; rippleColor?: string; testID?: string };
export class InnerBaseButton extends React.Component<BaseButtonWithRefProps> {
  render() {
    const { rippleColor, ...rest } = this.props;
    return <LegacyRawButton ref={this.props.innerRef} {...rest} />;
  }
}`;

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'Vue wrapper refs in %s',
  target => {
    const port = portSource(
      `wrapper-ref/${target}`,
      { 'index.tsx': source },
      target,
    );
    const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
    const load = async (): Promise<Record<string, Component>> =>
      import(/* @vite-ignore */ `${port.outDir}/${entry}`);

    it('keeps the animated host available to registered handlers until unmount', async () => {
      expect(statusOf(port, 'KeyboardProvider')).toBe('ported');
      const { KeyboardProvider } = await load();
      let box: { current: unknown } = { current: null };
      const register = (next: typeof box) => {
        box = next;
      };
      const label = ref('first');
      mount(
        root,
        defineComponent({
          render: () => h(KeyboardProvider, { register, testID: label.value }),
        }),
      );
      try {
        await nextTick();
        const node = hostInstance(box.current);
        expect(node).toBeDefined();
        label.value = 'second';
        await nextTick();
        expect(box.current).toBe(node);
        expect(
          fabric.find(each => each.props.testID === 'second'),
        ).toBeDefined();
      } finally {
        unmount(root);
      }
      expect(box.current).toBeNull();
    });

    it('releases a replaced innerRef and clears the new object ref on unmount', async () => {
      expect(statusOf(port, 'InnerBaseButton')).toBe('ported');
      const { InnerBaseButton } = await load();
      const seen: unknown[] = [];
      const attach = (node: unknown) => {
        seen.push(node);
        return () => seen.push('released');
      };
      const box = { current: null };
      const innerRef = shallowRef<typeof attach | typeof box>(attach);
      const label = ref('idle');
      mount(
        root,
        defineComponent({
          render: () =>
            h(InnerBaseButton, {
              innerRef: innerRef.value,
              testID: label.value,
            }),
        }),
      );
      try {
        await nextTick();
        expect(hostInstance(seen[0])).toBeDefined();
        label.value = 'pressed';
        await nextTick();
        expect(seen).toHaveLength(1);
        innerRef.value = box;
        await nextTick();
        expect(seen).toEqual([seen[0], 'released']);
        expect(box.current).toBe(seen[0]);
      } finally {
        unmount(root);
      }
      expect(box.current).toBeNull();
    });

    it('typechecks the wrappers', () => {
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });
  },
);
