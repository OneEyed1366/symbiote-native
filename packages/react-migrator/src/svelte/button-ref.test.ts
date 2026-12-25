// Class components forwarding `this.props.innerRef` onto a child component in Svelte
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  hostInstance,
  mount,
  unmount,
} from '@symbiote-native/svelte/native-view-bridge';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const PARENT_FILE = fileURLToPath(
  new URL('./fixtures/button-ref-parent.svelte', import.meta.url),
);
const ROOT_TAG = 90_971;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

const SOURCE = `
import * as React from 'react';
import { View } from 'react-native';

type RawProps = {
  testID?: string;
  delayLongPress?: number;
  underlayColor?: string;
  innerRef?: React.Ref<View>;
  rippleColor?: string;
  accessibilityLabel?: string;
  onGestureEvent?: (e: unknown) => void;
  onHandlerStateChange?: (e: unknown) => void;
  onActiveStateChange?: (active: boolean) => void;
  style?: Record<string, unknown>;
  children?: React.ReactNode;
};

const LegacyRawButton = (props: RawProps) => <View {...props} />;
const LegacyBaseButton = ({ ref, ...props }: RawProps & { ref?: React.Ref<View> }) =>
  <InnerBaseButton innerRef={ref} {...props} />;

type BaseButtonWithRefProps = RawProps & {
  innerRef?: React.Ref<View>;
};

export class InnerBaseButton extends React.Component<BaseButtonWithRefProps> {
  static defaultProps = {
    delayLongPress: 600,
  };
  private onGestureEvent = (e: unknown) => {
    this.props.onGestureEvent?.(e);
  };
  private onHandlerStateChange = (e: unknown) => {
    this.props.onHandlerStateChange?.(e);
  };
  override render() {
    const { rippleColor, ...rest } = this.props;
    return (
      <LegacyRawButton
        ref={this.props.innerRef}
        rippleColor={rippleColor}
        {...rest}
        onGestureEvent={this.onGestureEvent}
        onHandlerStateChange={this.onHandlerStateChange}
      />
    );
  }
}

export class InnerRectButton extends React.Component<BaseButtonWithRefProps & { activeOpacity?: number; underlayColor?: string }> {
  static defaultProps = {
    activeOpacity: 0.105,
    underlayColor: 'black',
  };
  private onActiveStateChange = (active: boolean) => {
    this.props.onActiveStateChange?.(active);
  };
  override render() {
    const { children, style, activeOpacity, ...rest } = this.props;
    return (
      <LegacyBaseButton
        {...rest}
        ref={this.props.innerRef}
        style={style}
        onActiveStateChange={this.onActiveStateChange}
      >
        {children}
      </LegacyBaseButton>
    );
  }
}
`;

type IParentHandle = {
  setRef: (next: unknown) => void;
  setProps: (next: {
    testID?: string;
    rippleColor?: string;
    accessibilityLabel?: string;
  }) => void;
};

describe('Svelte class innerRef forwarding on child components', () => {
  afterEach(() => {
    unmount(ROOT_TAG);
    fabric.reset();
  });

  it('ports InnerBaseButton and InnerRectButton and typechecks cleanly', () => {
    const ported = portSource(
      'svelte-button-ref',
      { 'index.tsx': SOURCE },
      PORT_TARGET.svelte,
    );

    expect(statusOf(ported, 'InnerBaseButton')).toBe('ported');
    expect(statusOf(ported, 'InnerRectButton')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
  });

  it.each(['InnerBaseButton', 'InnerRectButton'] as const)(
    '%s: attaches callback/object refs, preserves props across updates, replaces and cleans up',
    async componentName => {
      const ported = portSource(
        `svelte-button-ref-${componentName}`,
        { 'index.tsx': SOURCE },
        PORT_TARGET.svelte,
      );
      const loaded = await import(
        /* @vite-ignore */ join(ported.outDir, 'index.ts')
      );
      const { default: Parent } = await import(/* @vite-ignore */ PARENT_FILE);

      const seen: unknown[] = [];
      const callbackWithCleanup = (node: unknown) => {
        seen.push(node);
        return () => seen.push('cleanup');
      };

      let parent!: IParentHandle;
      mount(ROOT_TAG, Parent, {
        register: (handle: IParentHandle) => {
          parent = handle;
        },
        Target: loaded[componentName],
        initialRef: callbackWithCleanup,
        initialTestID: 'idle',
        initialRippleColor: 'red',
        initialLabel: 'first',
      });
      await tick();

      const first = live.findLive(
        live.appRoot(),
        each => each.props.testID === 'idle',
      );
      expect(first?.props.rippleColor).toBe('red');
      expect(first?.props.accessibilityLabel).toBe('first');
      expect(hostInstance(seen[0])).toBeDefined();
      expect(seen).toHaveLength(1);

      parent.setProps({
        testID: 'pressed',
        rippleColor: 'blue',
        accessibilityLabel: 'second',
      });
      await tick();
      const updated = live.findLive(
        live.appRoot(),
        each => each.props.testID === 'pressed',
      );
      expect(updated?.props.rippleColor).toBe('blue');
      expect(updated?.props.accessibilityLabel).toBe('second');
      expect(seen).toHaveLength(1);

      const box: { current: unknown } = { current: null };
      parent.setRef(box);
      await tick();
      expect(seen).toEqual([seen[0], 'cleanup']);
      expect(box.current).toBe(seen[0]);

      const voidCalls: unknown[] = [];
      parent.setRef((node: unknown) => {
        voidCalls.push(node);
      });
      await tick();
      expect(box.current).toBeNull();
      expect(voidCalls).toEqual([seen[0]]);

      unmount(ROOT_TAG);
      await tick();
      expect(voidCalls).toEqual([seen[0], null]);
    },
  );
});
