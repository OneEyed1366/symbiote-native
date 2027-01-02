// Named forwarded ref prop (`innerRef={ref}`) in Vue TSX wrappers
import {
  defineComponent,
  h,
  nextTick,
  ref,
  shallowRef,
} from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { hostInstance, mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const ROOT_TAG = 90_978;
const fabric = installRecordingFabric();

const BUTTON_SOURCE = `
import * as React from 'react';
import { View } from 'react-native';

type RefProp =
  | { current: object | null }
  | ((node: unknown) => void | (() => void))
  | undefined;

type BaseProps = {
  testID?: string;
  innerRef?: RefProp;
  onActiveStateChange?: (active: boolean) => void;
  children?: React.ReactNode;
};

const LegacyRawButton = ({
  testID,
  children,
}: {
  testID?: string;
  children?: React.ReactNode;
}) => <View testID={testID}>{children}</View>;

export class InnerBaseButton extends React.Component<BaseProps> {
  override render() {
    const { innerRef, ...rest } = this.props;
    return <LegacyRawButton ref={innerRef} {...rest} />;
  }
}

export const LegacyBaseButton = ({
  ref,
  ...props
}: Omit<BaseProps, 'innerRef'> & { ref?: RefProp }) => (
  <InnerBaseButton innerRef={ref} {...props} />
);
`;

const SHADOWED_SOURCE = `
import * as React from 'react';
import { View } from 'react-native';

type RefProp = ((node: unknown) => void) | undefined;

const Inner = ({ innerRef }: { innerRef?: RefProp }) => (
  <View testID={innerRef ? 'has' : 'none'} />
);

export const Shadowed = ({
  ref,
}: {
  ref?: RefProp;
}) => {
  const renderInner = (ref: RefProp) => <Inner innerRef={ref} />;
  return renderInner(undefined);
};
`;

describe('Vue TSX named forwarded ref prop', () => {
  afterEach(() => {
    unmount(ROOT_TAG);
    fabric.reset();
  });

  it('ports LegacyBaseButton and typechecks cleanly', () => {
    const result = portSource(
      'named-ref-typecheck/vue-tsx',
      { 'index.tsx': BUTTON_SOURCE },
      PORT_TARGET.vueTsx,
    );
    expect(statusOf(result, 'LegacyBaseButton')).toBe('ported');
    expect(typecheckPort(result.outDir, PORT_TARGET.vueTsx)).toEqual([]);
  });

  it('attaches, updates, replaces, and detaches the host ref while preserving attrs and slots', async () => {
    const result = portSource(
      'named-ref-runtime/vue-tsx',
      { 'index.tsx': BUTTON_SOURCE },
      PORT_TARGET.vueTsx,
    );
    expect(statusOf(result, 'LegacyBaseButton')).toBe('ported');
    const seenA: unknown[] = [];
    const seenB: unknown[] = [];
    const attachA = (node: unknown) => {
      seenA.push(node);
      return () => seenA.push('releasedA');
    };
    const attachB = (node: unknown) => {
      seenB.push(node);
      return () => seenB.push('releasedB');
    };
    const box = { current: null as unknown };
    const activeRef = shallowRef<typeof attachA | typeof attachB | typeof box>(
      attachA,
    );
    const label = ref('first');
    const activeCalls: boolean[] = [];
    const mod = (await import(
      /* @vite-ignore */ `${result.outDir}/index.tsx`
    )) as { LegacyBaseButton: Component };

    mount(
      ROOT_TAG,
      defineComponent({
        render: () =>
          h(
            mod.LegacyBaseButton,
            {
              ref: activeRef.value,
              testID: label.value,
              onActiveStateChange: (active: boolean) =>
                activeCalls.push(active),
            },
            { default: () => h('view', { testID: 'slot-child' }) },
          ),
      }),
    );

    try {
      await nextTick();
      expect(seenA).toHaveLength(1);
      const node = seenA[0];
      expect(hostInstance(node)).toBeDefined();
      expect(fabric.find(each => each.props.testID === 'first')).toBeDefined();
      expect(
        fabric.find(each => each.props.testID === 'slot-child'),
      ).toBeDefined();

      label.value = 'second';
      await nextTick();
      expect(seenA).toHaveLength(1);
      expect(fabric.find(each => each.props.testID === 'second')).toBeDefined();
      expect(
        fabric.find(each => each.props.testID === 'slot-child'),
      ).toBeDefined();

      activeRef.value = attachB;
      await nextTick();
      expect(seenA).toEqual([node, 'releasedA']);
      expect(seenB).toEqual([node]);

      activeRef.value = box;
      await nextTick();
      expect(seenB).toEqual([node, 'releasedB']);
      expect(box.current).toBe(node);
    } finally {
      unmount(ROOT_TAG);
    }
    expect(box.current).toBeNull();
  });

  it('does not rewrite an unrelated innerRef identifier', () => {
    const result = portSource(
      'vue-tsx-named-ref/shadowed',
      { 'index.tsx': SHADOWED_SOURCE },
      PORT_TARGET.vueTsx,
    );
    expect(statusOf(result, 'Shadowed')).toBe('ported');
    expect(typecheckPort(result.outDir, PORT_TARGET.vueTsx)).toEqual([]);
  });
});
