// Kept-class touchables: helper-method JSX, Children.only, typed state, and static helpers
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { transformSync } from 'esbuild';
import * as solid from 'solid-js';
import {
  Comment,
  createTextVNode,
  defineComponent,
  h,
  nextTick,
  shallowRef,
} from '@vue/runtime-core';
import type { Component, VNode } from '@vue/runtime-core';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric, payloadOf } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';
import * as enginePortRuntime from '@symbiote-native/engine/port-runtime';
import {
  CHILD_ITEMS,
  Children as SharedChildren,
  ChildToken,
  drawData,
} from '@symbiote-native/engine/port-runtime';

const ALL_TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
  PORT_TARGET.react,
];

const KEPT_ELEMENT_TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.angular,
  PORT_TARGET.react,
];

const HIGHLIGHT_CLASS = [
  "import * as React from 'react';",
  "import { Component } from 'react';",
  "import type { ViewProps, ViewStyle } from 'react-native';",
  "import { View } from 'react-native';",
  'interface State {',
  '  extraChildStyle: null | { opacity?: number };',
  '  extraUnderlayStyle: null | { backgroundColor?: string };',
  '}',
  'type IProps = ViewProps & {',
  '  activeOpacity?: number;',
  '  underlayColor?: string;',
  '};',
  'export default class HighlightBox extends Component<IProps, State> {',
  '  static defaultProps = {',
  '    activeOpacity: 0.5,',
  "    underlayColor: 'black',",
  '  };',
  '  constructor(props: IProps) {',
  '    super(props);',
  '    this.state = {',
  '      extraChildStyle: null,',
  '      extraUnderlayStyle: null,',
  '    };',
  '  }',
  '  showUnderlay = () => {',
  '    this.setState(prev => ({',
  '      extraChildStyle: {',
  '        opacity: prev.extraChildStyle ? 1 : this.props.activeOpacity,',
  '      },',
  '      extraUnderlayStyle: {',
  '        backgroundColor: this.props.underlayColor,',
  '      },',
  '    }));',
  '  };',
  '  renderEmpty = () => <View testID="empty-child" />;',
  '  renderChildren() {',
  '    if (!this.props.children) {',
  '      return this.renderEmpty();',
  '    }',
  '    const child = React.Children.only(',
  '      this.props.children,',
  '    ) as React.ReactElement<ViewProps>;',
  '    return React.cloneElement(child, {',
  '      style: this.state.extraChildStyle',
  '        ? [child.props.style, this.state.extraChildStyle as ViewStyle]',
  '        : child.props.style,',
  '    });',
  '  }',
  '  override render() {',
  '    const { style = {}, ...rest } = this.props;',
  '    const { extraUnderlayStyle } = this.state;',
  '    return (',
  '      <View {...rest} style={[style, extraUnderlayStyle as ViewStyle]}>',
  '        {this.renderChildren()}',
  '      </View>',
  '    );',
  '  }',
  '}',
].join('\n');

const NATIVE_FEEDBACK_CLASS = [
  "import * as React from 'react';",
  "import { Component } from 'react';",
  "import { View } from 'react-native';",
  'type IProps = { testID?: string; useForeground?: boolean };',
  'export default class RippleFeedback extends Component<IProps> {',
  '  static defaultProps = { useForeground: true };',
  '  static SelectableBackground = (rippleRadius?: number) => ({',
  "    type: 'ThemeAttrAndroid' as const,",
  "    attribute: 'selectableItemBackground' as const,",
  '    rippleRadius,',
  '  });',
  '  static Ripple = (color: string, borderless: boolean, rippleRadius?: number) => ({',
  "    type: 'RippleAndroid' as const,",
  '    color,',
  '    borderless,',
  '    rippleRadius,',
  '  });',
  '  static canUseNativeForeground = () => true;',
  '  static describe() {',
  "    return 'ripple-feedback';",
  '  }',
  '  override render() {',
  '    return <View testID={this.props.testID} />;',
  '  }',
  '}',
].join('\n');

const NATIVE_FEEDBACK_CONSUMER = [
  "import RippleFeedback from './RippleFeedback';",
  'export const bg = RippleFeedback.SelectableBackground(8);',
  "export const ripple = RippleFeedback.Ripple('red', true, 12);",
  'export const canFg = RippleFeedback.canUseNativeForeground();',
  'export const label = RippleFeedback.describe();',
  'export const defaults = RippleFeedback.defaultProps;',
].join('\n');

function loadKeptModule(file: string): Record<string, unknown> {
  const cache = new Map<string, { exports: Record<string, unknown> }>();
  function load(path: string): Record<string, unknown> {
    const existing = cache.get(path);
    if (existing) return existing.exports;
    const module = { exports: {} };
    cache.set(path, module);
    const code = transformSync(readFileSync(path, 'utf8'), {
      loader: path.endsWith('.tsx') ? 'tsx' : 'ts',
      format: 'cjs',
      jsx: 'transform',
    }).code;
    runInNewContext(code, {
      module,
      exports: module.exports,
      require: (name: string) => {
        if (name === 'solid-js') return solid;
        if (name === '@symbiote-native/engine/port-runtime')
          return enginePortRuntime;
        if (
          name === '@symbiote-native/solid/port-runtime' ||
          name === '@symbiote-native/svelte/port-runtime'
        ) {
          return {
            keptElement: (Kept: object) =>
              enginePortRuntime.copyStatics(() => null, Kept),
          };
        }
        if (!name.startsWith('.')) return {};
        const base = resolve(dirname(path), name);
        if (base.endsWith('.svelte')) return { default: () => null };
        const target = [base, `${base}.ts`, `${base}.tsx`].find(existsSync);
        if (!target) throw new Error(`Cannot resolve ${name} from ${path}`);
        return load(target);
      },
    });
    return module.exports;
  }
  return load(file);
}

const ONLY_ERROR =
  'React.Children.only expected to receive a single React element child.';

describe('kept class with helper-method JSX, Children.only, and constructor state', () => {
  it.each(ALL_TARGETS)('ports and passes tsc in %s', target => {
    const ported = portSource(
      `kept-highlight-${target}`,
      { 'index.tsx': HIGHLIGHT_CLASS },
      target,
    );

    expect(statusOf(ported, 'HighlightBox')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});

describe('keptElement static helpers', () => {
  it.each([
    PORT_TARGET.vueSfc,
    PORT_TARGET.vueTsx,
    PORT_TARGET.solid,
    PORT_TARGET.svelte,
  ])(
    'preserves a local kept class static for consumers in %s',
    async target => {
      const ported = portSource(
        `kept-local-static-${target}`,
        {
          'index.tsx': [
            "import { Component } from 'react';",
            'class Fallback extends Component {',
            '  static forceTouchAvailable = false;',
            '  componentDidMount() {}',
            '  override render() { return null; }',
            '}',
            'export const Selected = Fallback;',
            'export const available = () => Selected.forceTouchAvailable;',
          ].join('\n'),
        },
        target,
      );
      for (const platform of ['ios', 'android'] as const) {
        expect(
          typecheckPort(ported.outDir, target, undefined, { platform }),
        ).toEqual([]);
      }
      if (target === PORT_TARGET.vueSfc || target === PORT_TARGET.vueTsx) {
        const result: {
          Selected: { forceTouchAvailable: boolean };
          available: () => boolean;
        } = await import(/* @vite-ignore */ `${ported.outDir}/index.ts`);
        expect(result.Selected.forceTouchAvailable).toBe(false);
        expect(result.available()).toBe(false);
      } else {
        const result = loadKeptModule(join(ported.outDir, 'index.ts'));
        expect(Reflect.get(result.Selected, 'forceTouchAvailable')).toBe(false);
        expect(
          Reflect.apply(result.available as () => boolean, undefined, []),
        ).toBe(false);
      }
    },
  );

  it.each(KEPT_ELEMENT_TARGETS)(
    'preserves static fields and methods in TypeScript in %s',
    target => {
      const ported = portSource(
        `kept-statics-${target}`,
        {
          'RippleFeedback.tsx': NATIVE_FEEDBACK_CLASS,
          'index.ts': NATIVE_FEEDBACK_CONSUMER,
        },
        target,
      );

      expect(statusOf(ported, 'RippleFeedback')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it('copies static fields, arrow helpers, and static methods onto the Vue wrapper at run time', async () => {
    const ported = portSource(
      'kept-statics-vue-run',
      {
        'RippleFeedback.tsx': NATIVE_FEEDBACK_CLASS,
        'index.ts': NATIVE_FEEDBACK_CONSUMER,
      },
      PORT_TARGET.vueSfc,
    );
    const mod: {
      bg: { type: string; attribute: string; rippleRadius?: number };
      ripple: {
        type: string;
        color: string;
        borderless: boolean;
        rippleRadius?: number;
      };
      canFg: boolean;
      label: string;
      defaults: { useForeground: boolean };
    } = await import(/* @vite-ignore */ `${ported.outDir}/index.ts`);

    expect(mod.bg).toEqual({
      type: 'ThemeAttrAndroid',
      attribute: 'selectableItemBackground',
      rippleRadius: 8,
    });
    expect(mod.ripple).toEqual({
      type: 'RippleAndroid',
      color: 'red',
      borderless: true,
      rippleRadius: 12,
    });
    expect(mod.canFg).toBe(true);
    expect(mod.label).toBe('ripple-feedback');
    expect(mod.defaults).toEqual({ useForeground: true });
  });

  it('forwards static defaultProps so a sibling class can spread them in Angular', () => {
    const genericTouchable = [
      "import * as React from 'react';",
      "import { View } from 'react-native';",
      'type IProps = { testID?: string; delayLongPress?: number; activeOpacity?: number };',
      'export default class GenericTouchable extends React.Component<IProps> {',
      '  static defaultProps = { delayLongPress: 600 };',
      '  state = { pressed: false };',
      '  override render() {',
      '    return <View testID={this.props.testID} />;',
      '  }',
      '}',
    ].join('\n');
    const opacityTouchable = [
      "import * as React from 'react';",
      "import { View } from 'react-native';",
      "import GenericTouchable from './GenericTouchable';",
      'type IProps = { testID?: string; delayLongPress?: number; activeOpacity?: number };',
      'export default class OpacityTouchable extends React.Component<IProps> {',
      '  static defaultProps = {',
      '    ...GenericTouchable.defaultProps,',
      '    activeOpacity: 0.2,',
      '  };',
      '  state = { pressed: false };',
      '  override render() {',
      '    return <View testID={this.props.testID} />;',
      '  }',
      '}',
    ].join('\n');
    const ported = portSource(
      'kept-statics-spread-angular',
      {
        'GenericTouchable.tsx': genericTouchable,
        'OpacityTouchable.tsx': opacityTouchable,
        'index.ts':
          "export { default as GenericTouchable } from './GenericTouchable'; export { default as OpacityTouchable } from './OpacityTouchable';",
      },
      PORT_TARGET.angular,
    );

    expect(statusOf(ported, 'GenericTouchable')).toBe('ported');
    expect(statusOf(ported, 'OpacityTouchable')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });
});

describe('Children.only runtime semantics', () => {
  it('returns the single valid element in shared-runtime and unwraps a single-item child source', () => {
    const token = new ChildToken({ testID: 't' });
    const drawn = drawData({ type: 'RCTView', props: { testID: 'd' } });
    const source = { [CHILD_ITEMS]: [token] };

    expect(SharedChildren.only(token)).toBe(token);
    expect(SharedChildren.only(drawn)).toBe(drawn);
    expect(SharedChildren.only(source)).toMatchObject({
      props: { testID: 't' },
    });
  });

  it('throws in shared-runtime when given non-elements, empty values, arrays, or multiple children', () => {
    const token = new ChildToken({ testID: 't' });
    const invalid: unknown[] = [
      null,
      undefined,
      false,
      'text',
      42,
      {},
      [],
      [token],
      [token, token],
      { [CHILD_ITEMS]: [] },
      { [CHILD_ITEMS]: [token, token] },
      { [CHILD_ITEMS]: ['text'] },
    ];
    for (const input of invalid) {
      expect(() => SharedChildren.only(input)).toThrow(ONLY_ERROR);
    }
  });

  it('returns the single valid VNode in vue-sfc for direct VNodes and slot functions', async () => {
    const port = portSource(
      'vue-children-only-valid',
      {
        'index.ts':
          "import { Children } from 'react'; export const only = (children: unknown) => Children.only(children);",
      },
      PORT_TARGET.vueSfc,
    );
    const { only }: { only: (children: unknown) => VNode } = await import(
      /* @vite-ignore */ join(port.outDir, port.entryOut)
    );
    const direct = h('RCTView');
    const result = only(direct);
    expect(result.type).toBe('RCTView');
    expect(result.props).toEqual({});

    const fromSlot = only(() => [
      h(Comment),
      h('RCTView', { 'test-id': 'slot-child' }),
    ]);
    expect(fromSlot.type).toBe('RCTView');
    expect(fromSlot.props).toEqual({ testId: 'slot-child' });
  });

  it('throws in vue-sfc when given non-elements, text nodes, empty slots, or multiple children', async () => {
    const port = portSource(
      'vue-children-only-invalid',
      {
        'index.ts':
          "import { Children } from 'react'; export const only = (children: unknown) => Children.only(children);",
      },
      PORT_TARGET.vueSfc,
    );
    const { only }: { only: (children: unknown) => VNode } = await import(
      /* @vite-ignore */ join(port.outDir, port.entryOut)
    );
    const first = h('RCTView');
    const second = h('RCTView');
    const invalid: unknown[] = [
      null,
      undefined,
      false,
      'text',
      42,
      h(Comment),
      createTextVNode('hello'),
      [],
      [first],
      [first, second],
      () => [],
      () => [h(Comment)],
      () => [createTextVNode('hello')],
      () => [first, second],
    ];
    for (const input of invalid) {
      expect(() => only(input)).toThrow(ONLY_ERROR);
    }
  });
});

describe('kept HighlightBox at run time in Vue', () => {
  const ROOT_TAG = 90_695;
  const fabric = installRecordingFabric();
  afterEach(() => unmount(ROOT_TAG));

  it('renders fallback JSX from helper method when no children are passed', async () => {
    const ported = portSource(
      'kept-highlight-empty-run',
      { 'index.tsx': HIGHLIGHT_CLASS },
      PORT_TARGET.vueSfc,
    );
    const mod: { default: Component } = await import(
      /* @vite-ignore */ `${ported.outDir}/index.ts`
    );
    mount(
      ROOT_TAG,
      defineComponent({
        render: () => h(mod.default, { testID: 'hl-empty' }),
      }),
    );
    await nextTick();
    expect(
      fabric.find(node => node.props.testID === 'empty-child'),
    ).toBeDefined();
  });

  it('clones the single child and applies underlay styles after setState', async () => {
    const ported = portSource(
      'kept-highlight-child-run',
      { 'index.tsx': HIGHLIGHT_CLASS },
      PORT_TARGET.vueSfc,
    );
    const mod: { default: Component } = await import(
      /* @vite-ignore */ `${ported.outDir}/index.ts`
    );
    const handle = shallowRef<{ showUnderlay(): void }>();
    mount(
      ROOT_TAG,
      defineComponent({
        render: () =>
          h(
            mod.default,
            {
              ref: handle,
              testID: 'hl-wrap',
              activeOpacity: 0.4,
              underlayColor: 'navy',
            },
            {
              default: () => [
                h('RCTView', { testID: 'hl-inner', style: { width: 20 } }),
              ],
            },
          ),
      }),
    );
    await nextTick();
    const innerBefore = fabric.find(node => node.props.testID === 'hl-inner');
    expect(innerBefore).toBeDefined();
    expect(payloadOf(innerBefore!.handle).opacity).toBeUndefined();

    handle.value?.showUnderlay();
    await nextTick();
    const innerAfter = fabric.find(node => node.props.testID === 'hl-inner');
    expect(innerAfter).toBeDefined();
    expect(payloadOf(innerAfter!.handle).opacity).toBe(0.4);
  });
});
