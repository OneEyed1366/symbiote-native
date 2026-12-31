// Kept-class cases: spread `defaultProps`, static helpers, and constructor `this.state`
import { defineComponent, h, nextTick, shallowRef } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const ALL_TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
  PORT_TARGET.react,
];

const BASE_DEFAULTS = `
export const BASE_DEFAULTS = {
  delayLongPress: 600,
};
`;

const SPREAD_DEFAULTS = [
  "import * as React from 'react';",
  "import { Animated, View } from 'react-native';",
  "import { BASE_DEFAULTS } from './base';",
  'type IProps = { testID?: string; delayLongPress?: number; activeOpacity?: number; style?: { opacity?: number } };',
  'export default class FadeButton extends React.Component<IProps> {',
  '  static defaultProps = {',
  '    ...BASE_DEFAULTS,',
  '    activeOpacity: 0.2,',
  '  };',
  '  getInitialOpacity = () => this.props.style?.opacity ?? 1;',
  '  opacity = new Animated.Value(this.getInitialOpacity());',
  '  render() {',
  '    const { style = {}, ...rest } = this.props;',
  '    return (',
  '      <View',
  '        {...rest}',
  '        accessibilityLabel={`${this.props.delayLongPress}:${this.props.activeOpacity}:${this.opacity.__getValue()}`}',
  '        style={[style, { opacity: this.opacity as unknown as number }]}',
  '      />',
  '    );',
  '  }',
  '}',
].join('\n');

const STATIC_HELPERS = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'type IProps = { testID?: string; useForeground?: boolean; style?: object };',
  'export default class RippleButton extends React.Component<IProps> {',
  '  static SelectableBackground = (rippleRadius?: number) => ({',
  "    type: 'ThemeAttrAndroid' as const,",
  '    rippleRadius,',
  '  });',
  '  static canUseNativeForeground = () => true;',
  '  getLabel() {',
  "    return this.props.useForeground ? 'fg' : 'bg';",
  '  }',
  '  render() {',
  '    const { style = {}, ...rest } = this.props;',
  '    return <View {...rest} style={style} accessibilityLabel={this.getLabel()} />;',
  '  }',
  '}',
].join('\n');

const CONSTRUCTOR_STATE = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'type IProps = { testID?: string; activeLabel?: string };',
  'type IState = { active: boolean };',
  'export default class HighlightButton extends React.Component<IProps, IState> {',
  '  constructor(props: IProps) {',
  '    super(props);',
  '    this.state = { active: false };',
  '  }',
  '  activate = () => {',
  '    this.setState({ active: true });',
  '  };',
  '  render() {',
  '    const { active } = this.state as IState;',
  '    const label = active ? (this.props.activeLabel ?? "active") : "idle";',
  '    return <View testID={this.props.testID} accessibilityLabel={label} />;',
  '  }',
  '}',
].join('\n');

describe('class component with spread static defaultProps', () => {
  it.each(ALL_TARGETS)('ports and passes tsc in %s', target => {
    const ported = portSource(
      `class-spread-defaults-${target}`,
      { 'base.ts': BASE_DEFAULTS, 'index.tsx': SPREAD_DEFAULTS },
      target,
    );

    expect(statusOf(ported, 'FadeButton')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

describe('class component with static arrow-function fields', () => {
  it.each(ALL_TARGETS)('ports and passes tsc in %s', target => {
    const ported = portSource(
      `class-static-helpers-${target}`,
      { 'index.tsx': STATIC_HELPERS },
      target,
    );

    expect(statusOf(ported, 'RippleButton')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

describe('class component with state initialized in constructor', () => {
  it.each(ALL_TARGETS)('ports and passes tsc in %s', target => {
    const ported = portSource(
      `class-ctor-state-${target}`,
      { 'index.tsx': CONSTRUCTOR_STATE },
      target,
    );

    expect(statusOf(ported, 'HighlightButton')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('ports constructor state when the class also uses createRef', () => {
    const withRef = CONSTRUCTOR_STATE.replace(
      '  constructor(props: IProps) {',
      '  boxRef = React.createRef<View>();\n  constructor(props: IProps) {',
    );
    const ported = portSource(
      'class-ctor-state-with-ref',
      { 'index.tsx': withRef },
      PORT_TARGET.vueSfc,
    );

    expect(statusOf(ported, 'HighlightButton')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  });
});

describe('kept touchable-shaped classes at run time', () => {
  const ROOT_TAG = 90_690;
  const fabric = installRecordingFabric();
  afterEach(() => unmount(ROOT_TAG));

  it('applies merged spread defaultProps and initializes fields in order', async () => {
    const ported = portSource(
      'class-spread-defaults-run',
      { 'base.ts': BASE_DEFAULTS, 'index.tsx': SPREAD_DEFAULTS },
      PORT_TARGET.vueSfc,
    );
    const mod: { default: Component } = await import(
      /* @vite-ignore */ `${ported.outDir}/index.ts`
    );
    mount(
      ROOT_TAG,
      defineComponent({
        render: () => h(mod.default, { testID: 'fade-default' }),
      }),
    );
    await nextTick();
    expect(
      fabric.find(node => node.props.testID === 'fade-default')?.props
        .accessibilityLabel,
    ).toBe('600:0.2:1');
  });

  it('initializes constructor state and re-renders on setState', async () => {
    const ported = portSource(
      'class-ctor-state-run',
      { 'index.tsx': CONSTRUCTOR_STATE },
      PORT_TARGET.vueSfc,
    );
    const mod: { default: Component } = await import(
      /* @vite-ignore */ `${ported.outDir}/index.ts`
    );
    const handle = shallowRef<{ activate(): void }>();
    mount(
      ROOT_TAG,
      defineComponent({
        render: () =>
          h(mod.default, {
            ref: handle,
            testID: 'hl-state',
            activeLabel: 'pressed',
          }),
      }),
    );
    await nextTick();
    expect(
      fabric.find(node => node.props.testID === 'hl-state')?.props
        .accessibilityLabel,
    ).toBe('idle');

    handle.value?.activate();
    await nextTick();
    expect(
      fabric.find(node => node.props.testID === 'hl-state')?.props
        .accessibilityLabel,
    ).toBe('pressed');
  });
});
