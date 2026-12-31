import '../slow-compile.fixture';
import {
  defineComponent,
  h,
  nextTick,
  ref,
  shallowRef,
} from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const button = (body: string, extra = '') => `
  import * as React from 'react';
  import { Animated, View } from 'react-native';
  type IProps = { label: string };
  export class Button extends React.Component<IProps> {
    private pressed: boolean;
    private detected: boolean;
    private opacity: Animated.Value;
    ${extra}
    constructor(props: IProps) {
      super(props);
      ${body}
    }
    activate() {
      this.pressed = true;
      this.opacity.setValue(0.3);
    }
    snapshot() { return [this.pressed, this.detected, this.opacity]; }
    render() { return <View accessibilityLabel={this.props.label} />; }
  }`;

type IHandle = {
  activate(): void;
  snapshot(): [boolean, boolean, { __getValue(): number }];
};

const ROOT = 90_675;
installRecordingFabric();
afterEach(() => unmount(ROOT));

it.each([0, 1])(
  'starts opacity at %i and retains the instance across updates',
  async initial => {
    const source = button(`this.pressed = false; this.detected = false;
    this.opacity = new Animated.Value(${initial});`);
    const port = portSource(`button-init-${initial}`, { 'index.tsx': source });
    expect(statusOf(port, 'Button')).toBe('ported');
    const mod: { Button: Component } = await import(
      /* @vite-ignore */ `${port.outDir}/index.ts`
    );
    const handle = shallowRef<IHandle>();
    const label = ref('before');
    mount(
      ROOT,
      defineComponent({
        render: () => h(mod.Button, { ref: handle, label: label.value }),
      }),
    );
    await nextTick();
    const opacity = handle.value?.snapshot()[2];
    expect(opacity?.__getValue()).toBe(initial);
    expect(handle.value?.snapshot()).toEqual([false, false, opacity]);
    handle.value?.activate();
    label.value = 'after';
    await nextTick();
    expect(handle.value?.snapshot()).toEqual([true, false, opacity]);
    expect(handle.value?.snapshot()[2]).toBe(opacity);
    expect(opacity?.__getValue()).toBe(0.3);
  },
);

it('keeps constructor state on a class with a ref', () => {
  const source = `
    import * as React from 'react';
    import { View } from 'react-native';
    export class Button extends React.Component<{}, { pressed: boolean }> {
      private boxRef = React.createRef<View>();
      constructor(props: {}) { super(props); this.state = { pressed: true }; }
      render() { return <View ref={this.boxRef} accessibilityLabel={String(this.state.pressed)} />; }
    }
  `;
  const port = portSource('button-constructor-state', { 'index.tsx': source });
  expect(statusOf(port, 'Button')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
});

it.each([
  ['undeclared', 'this.other = true;'],
  ['computed', "this['pressed'] = true;"],
  ['branch', 'if (props.label) this.pressed = true;'],
  ['repeat', 'this.pressed = false; this.pressed = true;'],
  ['effect', 'this.pressed = check();'],
  ['dependency', 'this.pressed = this.detected;'],
  ['custom', 'this.opacity = new Custom(0);'],
  ['extra-argument', 'this.opacity = new Animated.Value(0, check());'],
  ['dynamic', 'this.opacity = new Animated.Value(check());'],
  ['mixed', 'this.pressed = false; check();'],
  ['compound', 'this.pressed ||= true;'],
  ['initialized', 'this.other = true;', 'private other = false;'],
  ['static', 'this.defaultProps = true;', 'static defaultProps: boolean;'],
  ['shadow', 'this.opacity = new Animated.Value(1);', ''],
  ['observed', 'this.pressed = true;', 'private before = this.pressed;'],
])('refuses unsafe constructor initialization (%s)', (name, body, extra) => {
  const source = button(body, extra);
  const port = portSource(`button-refuse-${name}`, {
    'index.tsx':
      name === 'shadow'
        ? source
            .replace('props: IProps', 'Animated: IProps')
            .replace('super(props)', 'super(Animated)')
        : source,
  });
  expect(statusOf(port, 'Button')).toContain('constructor');
});
