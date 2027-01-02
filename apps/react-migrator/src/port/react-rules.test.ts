// The general rules of a React port, and the import rule every JSX target shares
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { mount, unmount } from '@symbiote-native/react';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { getNativeTag } from '@symbiote-native/engine';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_STATUS } from './ledger';
import { PORT_TARGET } from './port-package';
import type { IPortTarget } from './port-package';
import { portSource, statusOf } from './rules-harness';

const SPEC = [
  "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
  'export interface NativeProps { onPing?: (event: { nativeEvent: { value: string } }) => void }',
  "export default codegenNativeComponent<NativeProps>('RNCBox');",
].join('\n');

const BOXED = [
  "import * as React from 'react';",
  "import { Text } from 'react-native';",
  "import NativeBox from './specs/NativeBox';",
  'export function Boxed({ label }: { label: string }) {',
  '  return (',
  '    <NativeBox aria-label={label} collapsable onPing={event => event.nativeEvent.value}>',
  '      <Text>hello {label}</Text>',
  '    </NativeBox>',
  '  );',
  '}',
].join('\n');

function portedFile(
  name: string,
  files: Record<string, string>,
  target: IPortTarget,
): string {
  const { outDir } = portSource(name, files, target);
  return readFileSync(join(outDir, 'index.tsx'), 'utf8');
}

describe('a React port', () => {
  const port = (): string =>
    portedFile(
      'react-boxed',
      { 'index.tsx': BOXED, 'specs/NativeBox.ts': SPEC },
      PORT_TARGET.react,
    );

  it('creates a native view by its name, after a bare import of its spec', () => {
    const code = port();

    expect(code).toMatch(/import '\.\/specs\/NativeBox';/);
    expect(code).toContain('const NativeBox = "RNCBox";');
    expect(code).toMatch(
      /createElement\(NativeBox, \{\s*"aria-label": label,\s*collapsable: true,/,
    );
  });

  it('types an inline handler of that view off the props of its spec', () => {
    expect(port()).toMatch(
      /event: Parameters<NonNullable<_NativeBoxProps\["onPing"\]>>\[0\]/,
    );
  });

  it('keeps the children as React reads them, a host primitive written as its tag', () => {
    const code = port();

    expect(code).toMatch(/<text>hello \{label\}<\/text>/);
    expect(code).not.toContain("from 'react-native';");
  });
});

it('types refs to a rewritten native component as host nodes in a React port', () => {
  const source = [
    "import * as React from 'react';",
    "import type { ComponentRef as RefOf } from 'react';",
    "import NativeBox from './specs/NativeBox';",
    'export type IBoxRef = RefOf<typeof NativeBox>;',
    'export function Boxed() {',
    '  const node = React.useRef<React.ElementRef<typeof NativeBox>>(null);',
    '  React.useLayoutEffect(() => node.current?.focus(), []);',
    '  return <NativeBox ref={node} />;',
    '}',
  ].join('\n');
  const files = { 'index.tsx': source, 'specs/NativeBox.ts': SPEC };
  const port = portSource('react-native-view-ref', files, PORT_TARGET.react);

  expect(statusOf(port, 'IBoxRef')).toBe(PORT_STATUS.ported);
  expect(statusOf(port, 'Boxed')).toBe(PORT_STATUS.ported);
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('keeps the host Text ref type through an ordinary prop and a forwarded ref', () => {
  const port = portSource(
    'react-text-ref-prop',
    {
      'index.tsx': `
      import React, { forwardRef as wrap, type Ref as TextRef } from 'react';
      import { Text as NativeText } from 'react-native';
      type IProps = { label: string };
      function Caption({ label, innerRef }: IProps & { innerRef: TextRef<NativeText> }) {
        return <NativeText ref={innerRef}>{label}</NativeText>;
      }
      function makeCaption<T extends IProps>() {
        return wrap<NativeText, T>((props, ref) => <Caption {...props} innerRef={ref} />);
      }
      export const Wrapped: React.FC<IProps & React.RefAttributes<NativeText>> = makeCaption<IProps>();
      export function localRef() {
        type NativeText = { label: string };
        const ref: TextRef<NativeText> = { current: { label: 'local' } };
        return ref;
      }`,
    },
    PORT_TARGET.react,
  );

  expect(statusOf(port, 'Wrapped')).toBe(PORT_STATUS.ported);
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('gives a native view callback ref the host handle when props are spread', () => {
  const source = [
    "import NativeBox from './specs/NativeBox';",
    'export function Boxed(props: { testID: string }) {',
    '  return <NativeBox ref={node => node?.focus()} {...props} />;',
    '}',
  ].join('\n');
  const port = portSource(
    'react-native-view-callback-ref',
    {
      'index.tsx': source,
      'specs/NativeBox.ts': SPEC,
    },
    PORT_TARGET.react,
  );

  expect(statusOf(port, 'Boxed')).toBe(PORT_STATUS.ported);
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('infers a native render result when its callback ref refers to the owning class', () => {
  const source = [
    "import { Component } from 'react';",
    "import type { NativeMethods } from 'react-native';",
    "import NativeBox from './specs/NativeBox';",
    'class Base<T extends object> extends Component<T> {',
    '  node: (Base<T> & NativeMethods) | null = null;',
    '  setNode: (node: (Base<T> & NativeMethods) | null) => void = node => { this.node = node; };',
    '}',
    'export class Boxed extends Base<{ testID: string }> {',
    '  render() {',
    '    return <NativeBox ref={node => this.setNode(node as (Boxed & NativeMethods) | null)} {...this.props} />;',
    '  }',
    '}',
  ].join('\n');
  const port = portSource(
    'react-native-view-ref-inference',
    {
      'index.tsx': source,
      'specs/NativeBox.ts': SPEC,
    },
    PORT_TARGET.react,
  );

  expect(statusOf(port, 'Boxed')).toBe(PORT_STATUS.ported);
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: (viewName: string) => viewName,
}));

it.each(['createElement', 'jsx'] as const)(
  'keeps inherited host and class refs through %s',
  async syntax => {
    const base = [
      "import { Component } from 'react';",
      "import { findNodeHandle, type NativeMethods as Methods } from 'react-native';",
      'export default class Base<P> extends Component<P> {',
      '  root: (Base<P> & Methods) | null = null;',
      '  attach: (value: (Base<P> & Methods) | null) => void = (value: (Base<P> & Methods) | null) => {',
      '    this.root = value;',
      '  };',
      '  current(previous?: (Base<P> & Methods) | null): (Base<P> & Methods) | null { return this.root; }',
      '  previous(value: Parameters<typeof this.current>[0]) { return value?.props; }',
      '  tag() { return findNodeHandle(this.root); }',
      '  paint(props: IPaint) { this.root?.setNativeProps(props); }',
      '}',
      'interface IPaint {',
      '  opacity: number;',
      '}',
    ].join('\n');
    const source = [
      "import Base from './Base';",
      "import type { NativeMethods } from 'react-native';",
      "import NativeBox from './specs/NativeBox';",
      'export class Boxed extends Base<{}> {',
      '  render() { return <NativeBox ref={node => this.attach(node as Base<{}> & NativeMethods)} />; }',
      '  replace(wrapper: Base<{}> & NativeMethods) { this.attach(wrapper); this.attach(null); }',
      '}',
      syntax === 'jsx'
        ? "import { createRef } from 'react';"
        : "import { createElement, createRef } from 'react';",
      'export const ref = createRef<Boxed>();',
      syntax === 'jsx'
        ? 'export const tree = <Boxed ref={ref} />;'
        : 'export const tree = createElement(Boxed, { ref });',
    ].join('\n');
    const port = portSource(
      `react-inherited-ref-${syntax}`,
      {
        'index.tsx': source,
        'Base.ts': base,
        'specs/NativeBox.ts': SPEC,
      },
      PORT_TARGET.react,
    );

    expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
    expect(readFileSync(join(port.outDir, port.entryOut), 'utf8')).toContain(
      'this.attach(node)',
    );
    type IBox = {
      current(): unknown;
      tag(): number | null;
      paint(props: { opacity: number }): void;
    };
    const fabric = installRecordingFabric();
    const loaded: { tree: ReactElement; ref: { current: IBox | null } } =
      await import(/* @vite-ignore */ join(port.outDir, port.entryOut));
    const root = 90_829;
    mount(root, loaded.tree);
    const box = loaded.ref.current;
    try {
      if (!box) throw new Error('missing wrapper ref');
      expect(typeof box.tag()).toBe('number');
      box.paint({ opacity: 0.4 });
      await Promise.resolve();
      const native = fabric.find(node => node.viewName === 'RNCBox');
      if (!native) throw new Error('missing native box');
      expect(getNativeTag(native.handle)).toBe(box.tag());
      expect(createLiveTree(fabric).nodeOf(native.handle).payload.opacity).toBe(
        0.4,
      );
    } finally {
      unmount(root);
    }
    expect(box.current()).toBeNull();
  },
);

it('rejects a JSX ref to an unrelated class', () => {
  const port = portSource(
    'react-incompatible-class-ref',
    {
      'index.tsx': `
      import { Component, createRef } from 'react';
      class Panel extends Component { open() {} render() { return null; } }
      class Label extends Component { read() {} render() { return null; } }
      export const tree = <Panel ref={createRef<Label>()} />;
    `,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([
    expect.stringContaining("Property 'open' is missing in type 'Label'"),
  ]);
});

it('types a callback ref when every choice is a native view', () => {
  const source = [
    "import NativeBox from './specs/NativeBox';",
    "import NativePanel from './specs/NativePanel';",
    'export function Boxed({ useBox, ...props }: { useBox: boolean; testID: string }) {',
    '  const Chosen = useBox ? NativeBox : NativePanel;',
    '  return <Chosen ref={node => node?.focus()} {...props} />;',
    '}',
  ].join('\n');
  const port = portSource(
    'react-native-view-choice-ref',
    {
      'index.tsx': source,
      'specs/NativeBox.ts': SPEC,
      'specs/NativePanel.ts': SPEC.replace('RNCBox', 'RNCPanel'),
    },
    PORT_TARGET.react,
  );

  expect(statusOf(port, 'Boxed')).toBe(PORT_STATUS.ported);
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('uses the native view name while preserving a React override of a chosen tag', () => {
  const source = [
    "import type { ComponentType } from 'react';",
    "import NativeBox from './specs/NativeBox';",
    'export function Boxed({ override }: { override?: ComponentType }) {',
    '  const Chosen = override || NativeBox;',
    '  return <Chosen />;',
    '}',
  ].join('\n');
  const port = portSource(
    'react-native-view-choice',
    {
      'index.tsx': source,
      'specs/NativeBox.ts': SPEC,
    },
    PORT_TARGET.react,
  );
  const code = readFileSync(join(port.outDir, port.entryOut), 'utf8');

  expect(statusOf(port, 'Boxed')).toBe(PORT_STATUS.ported);
  expect(code).toContain('const NativeBox = "RNCBox"');
  expect(code).toContain('const Chosen = override || NativeBox');
  expect(code).toContain('createElement(Chosen, {});');
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('keeps an asserted native fallback and calls the selected React component', async () => {
  const port = portSource(
    'react-asserted-view-choice',
    {
      'specs/NativeBox.ts': SPEC,
      'index.tsx': `
      import type { ComponentClass } from 'react';
      import NativeBox from './specs/NativeBox';
      type IConfig = { component?: ComponentClass<{ source: string }> | typeof NativeBox };
      export function Boxed(config?: IConfig) {
        const Chosen = (config?.component as typeof NativeBox | undefined) || NativeBox;
        return <Chosen key="box" testID="child" />;
      }
    `,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
  const { Boxed } = await import(
    /* @vite-ignore */ join(port.outDir, port.entryOut)
  );
  expect(Boxed().type).toBe('RNCBox');
  const component = () => null;
  const child = Boxed({ component });
  expect(child.type).toBe(component);
  expect(child.key).toBe('box');
  expect(child.props.testID).toBe('child');
});

it('keeps a required component override distinct from the fallback string', () => {
  const port = portSource(
    'react-required-view-choice',
    {
      'specs/NativeBox.ts': SPEC,
      'index.tsx': `
      import NativeBox from './specs/NativeBox';
      export function Boxed(component: typeof NativeBox) {
        const Chosen = (component as typeof NativeBox) || NativeBox;
        return <Chosen />;
      }
    `,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('preserves the props type of a native spec whose value becomes a tag name', () => {
  const source = [
    "import type { ComponentProps } from 'react';",
    "import NativeBox from './specs/NativeBox';",
    'export type IBoxProps = ComponentProps<typeof NativeBox>;',
    'export function Boxed(props: IBoxProps) {',
    '  return <NativeBox {...props} />;',
    '}',
    'export const ping: IBoxProps = {',
    '  onPing: (event) => event.nativeEvent.value.toUpperCase(),',
    '};',
  ].join('\n');
  const port = portSource(
    'react-native-view-props-type',
    {
      'index.tsx': source,
      'specs/NativeBox.ts': SPEC,
    },
    PORT_TARGET.react,
  );

  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('keeps a chosen React component when a parameter shadows a native spec', () => {
  const source = [
    "import type { ComponentType } from 'react';",
    "import NativeBox from './specs/NativeBox';",
    'export const Direct = () => <NativeBox />;',
    'export function Boxed(NativeBox: ComponentType, override?: ComponentType) {',
    '  const Chosen = override || NativeBox;',
    '  return <Chosen />;',
    '}',
  ].join('\n');
  const code = portedFile(
    'react-shadowed-view-choice',
    {
      'index.tsx': source,
      'specs/NativeBox.ts': SPEC,
    },
    PORT_TARGET.react,
  );

  expect(code).toContain('createElement(NativeBox, {})');
  expect(code).toContain('return <Chosen />;');
});

it('keeps responder props optional when they are inherited in a React port', () => {
  const source = [
    "import type { GestureResponderHandlers } from 'react-native';",
    'export interface IShapeProps extends GestureResponderHandlers { testID: string }',
    "export const props: IShapeProps = { testID: 'shape' };",
  ].join('\n');
  const port = portSource(
    'react-responder-props',
    { 'index.ts': source },
    PORT_TARGET.react,
  );

  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it('keeps layout props compatible when a React port inherits them from two interfaces', () => {
  const source = [
    "import type { LayoutChangeEvent, ViewProps } from 'react-native';",
    'type IShapeLayout = { onLayout?: ((event: LayoutChangeEvent) => void) | undefined };',
    'export interface ISvgProps extends IShapeLayout, ViewProps {}',
    'export const props: ISvgProps = { onLayout: event => event.preventDefault() };',
  ].join('\n');
  const port = portSource(
    'react-layout-prop-inheritance',
    { 'index.ts': source },
    PORT_TARGET.react,
  );

  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it.each(Object.values(PORT_TARGET))(
  '%s keeps library handlers when composing a subset of ViewProps',
  target => {
    const port = portSource(
      `composed-view-props-${target}`,
      {
        'view.ts': [
          "import type { ViewProps as VP } from 'react-native';",
          "export type IBase = Omit<VP, 'hitSlop' | 'pointerEvents'>;",
        ].join('\n'),
        'index.ts': [
          "import type { IBase } from './view';",
          "import type { GestureResponderEvent } from 'react-native';",
          'type IPress = {',
          '  onPress?: (event: GestureResponderEvent) => void;',
          '  onPressIn?: (event: GestureResponderEvent) => void;',
          '  onPressOut?: (event: GestureResponderEvent) => void;',
          '  onLongPress?: (event: GestureResponderEvent) => void;',
          '};',
          'export interface IProps extends IPress, IBase { hitSlop?: string }',
          "export const props: IProps = { testID: 'box', onPress: e => e.nativeEvent.touches.length };",
        ].join('\n'),
      },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it('preserves the keys of a local Omit type used with native props', () => {
  const source = [
    "import type { ViewProps } from 'react-native';",
    'type Omit<T, K> = { source: T; key: K };',
    "export function read(props: Omit<ViewProps, 'testID'>): 'testID' { return props.key; }",
  ].join('\n');
  for (const target of [PORT_TARGET.vueSfc, PORT_TARGET.react]) {
    const port = portSource(
      `${target}-local-omit`,
      { 'index.ts': source },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  }
});

it('keeps the RN style array type when Angular inherits a subset of ViewProps', () => {
  const port = portSource(
    'angular-inherited-view-style',
    {
      'view.ts': [
        "import type { ViewProps as VP } from 'react-native';",
        "export type IBase = Omit<VP, 'hitSlop'>;",
        "export type INoStyle = Omit<VP, 'style'>;",
      ].join('\n'),
      'index.ts': [
        "import type { IBase, INoStyle } from './view';",
        "import type { StyleProp, ViewProps, ViewStyle } from 'react-native';",
        'export interface IProps extends IBase { hitSlop?: string }',
        'export interface ICustom extends INoStyle { style?: string }',
        'export const view: ViewProps = { style: [{ opacity: 0.5 }, false] };',
        'export const styles = (props: IProps): StyleProp<ViewStyle>[] => [view.style, props.style];',
      ].join('\n'),
    },
    PORT_TARGET.angular,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});

it('uses the same Solid children type for a library element and a native view', () => {
  const source = [
    "import type { ReactNode } from 'react';",
    "import type { ViewProps } from 'react-native';",
    'export interface IGroup { children?: ReactNode }',
    'export interface IGraphic extends IGroup, ViewProps {}',
    "import { View } from 'react-native';",
    'export function Graphic({ children }: IGraphic) { return <View>{children}</View>; }',
  ].join('\n');
  const port = portSource(
    'solid-graphic-children',
    { 'index.tsx': source },
    PORT_TARGET.solid,
  );
  expect(statusOf(port, 'Graphic')).toBe(PORT_STATUS.ported);
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});

it('keeps press props compatible when a React port inherits them alongside ViewProps', () => {
  const source = [
    "import type { GestureResponderEvent, ViewProps } from 'react-native';",
    'type IShapePress = {',
    '  onPress?: (event: GestureResponderEvent) => void;',
    '  onPressIn?: (event: GestureResponderEvent) => void;',
    '  onPressOut?: (event: GestureResponderEvent) => void;',
    '};',
    'export function forward(shape: IShapePress, event: GestureResponderEvent) {',
    '  shape.onPress?.(event);',
    '  return event.nativeEvent.changedTouches.length;',
    '}',
    'export interface ISvgProps extends IShapePress, ViewProps {}',
    'export const props: ISvgProps = { onPress: event => event.preventDefault() };',
    'export const touches = (event: GestureResponderEvent) => event.nativeEvent.touches.length;',
  ].join('\n');
  const port = portSource(
    'react-press-prop-inheritance',
    { 'index.ts': source },
    PORT_TARGET.react,
  );

  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it.each([PORT_TARGET.react, PORT_TARGET.solid, PORT_TARGET.vueTsx])(
  '%s uses the responder prop type when a local handler only forwards the event',
  target => {
    const source = [
      "import { View, type ViewProps } from 'react-native';",
      "import type * as Native from 'react-native';",
      'export function Box({ ...props }: ViewProps) {',
      '  const onMoveShouldSetResponder = (event: Native.GestureResponderEvent) =>',
      '    props.onMoveShouldSetResponder?.(event) ?? false;',
      '  return <View onMoveShouldSetResponder={onMoveShouldSetResponder} />;',
      '}',
      'export function countTouches(event: Native.GestureResponderEvent): number {',
      '  return event.nativeEvent.touches.length;',
      '}',
    ].join('\n');
    const port = portSource(
      `forward-responder-event-${target}`,
      { 'index.tsx': source },
      target,
    );

    expect(typecheckPort(port.outDir, target)).toEqual([]);
    const code = readFileSync(join(port.outDir, 'index.tsx'), 'utf8');
    expect(code).toContain('countTouches(event: Native.GestureResponderEvent)');
  },
);

const WITH_BAD = [
  BOXED,
  'export function Bad() {',
  '  return <NativeBox xml:lang="en" />;',
  '}',
].join('\n');

describe('a React port that meets a form it has no rule for', () => {
  const files = { 'index.tsx': WITH_BAD, 'specs/NativeBox.ts': SPEC };

  it('refuses that declaration alone, with the reason in the ledger', () => {
    const ported = portSource('react-refused', files, PORT_TARGET.react);

    expect(statusOf(ported, 'Bad')).toBe('namespaced JSX attribute');
    expect(statusOf(ported, 'Boxed')).toBe(PORT_STATUS.ported);
  });

  it('leaves the refused declaration out of the written module', () => {
    const code = portedFile('react-refused-code', files, PORT_TARGET.react);

    expect(code).toContain('export function Boxed');
    expect(code).not.toContain('Bad');
  });
});

const LABEL = 'export function Label() {\n  return <text>hi</text>;\n}';
const ROW = [
  "import { Label } from './Label';",
  'export function Row() {',
  '  return (',
  '    <view>',
  '      <Label />',
  '    </view>',
  '  );',
  '}',
].join('\n');

describe.each([PORT_TARGET.react, PORT_TARGET.solid, PORT_TARGET.vueTsx])(
  'a %s port',
  target => {
    it('keeps the event payload typed when porting an Animated listener', () => {
      const source = [
        "import { Animated } from 'react-native';",
        'export const position = new Animated.Value(0);',
        'export const onScroll = Animated.event<{ offset: number }>([{ nativeEvent: { offset: position } }], {',
        '  useNativeDriver: true,',
        '  listener: ({ nativeEvent }) => position.setValue(nativeEvent.offset),',
        '});',
        'const report = (event: Parameters<typeof onScroll>[0]) => position.setValue(event.nativeEvent.offset);',
        'export const forked = Animated.forkEvent(onScroll, report);',
        'Animated.unforkEvent(forked, report);',
      ].join('\n');
      const port = portSource(
        `animated-event-payload-${target}`,
        { 'index.ts': source },
        target,
      );

      expect(typecheckPort(port.outDir, target)).toEqual([]);
    });

    it('keeps the import of a component that only a JSX tag names', () => {
      const files = { 'index.tsx': ROW, 'Label.tsx': LABEL };

      const code = portedFile(`tag-import-${target}`, files, target);

      expect(code).toMatch(/import .*Label.* from ['"]\.\/Label/);
    });
  },
);
