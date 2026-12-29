import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const NON_REACT_TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
] as const;

describe('maps non-React refusal fixes', () => {
  it('ports bare <React.Fragment> without refusing as a JSX member tag', () => {
    const files = {
      'index.tsx': [
        "import * as React from 'react';",
        "import { View } from 'react-native';",
        'export function Group(props: { show?: boolean }) {',
        '  const { show } = props;',
        '  return (',
        '    <React.Fragment>',
        '      {show ? <View /> : null}',
        '    </React.Fragment>',
        '  );',
        '}',
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`maps-react-fragment-${target}`, files, target);
      expect(statusOf(ported, 'Group'), target).not.toBe('JSX member tag');
      expect(statusOf(ported, 'Group'), target).toBe('ported');
    }
  });

  it('folds React.createRef constructor initializers onto class fields', () => {
    const files = {
      'index.tsx': [
        "import * as React from 'react';",
        "import { View, type ViewProps } from 'react-native';",
        'export class CircleBox extends React.Component<ViewProps> {',
        '  private circle: React.RefObject<View | null>;',
        '  constructor(props: ViewProps) {',
        '    super(props);',
        '    this.circle = React.createRef<View>();',
        '  }',
        '  setNativeProps(props: Partial<ViewProps>) {',
        '    this.circle.current?.setNativeProps(props);',
        '  }',
        '  render() {',
        '    const { testID } = this.props;',
        '    return <View testID={testID} ref={this.circle} />;',
        '  }',
        '}',
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `maps-create-ref-ctor-${target}`,
        files,
        target,
      );
      expect(statusOf(ported, 'CircleBox'), target).not.toBe(
        'class component member constructor has no rule',
      );
    }
  });

  it('keeps refusing member JSX tags other than bare React.Fragment', () => {
    const files = {
      'index.tsx': [
        "import * as React from 'react';",
        'const NS = { Item: () => null };',
        'export function Bad() {',
        '  return <NS.Item />;',
        '}',
      ].join('\n'),
    };
    const ported = portSource(
      'maps-other-member-tag',
      files,
      PORT_TARGET.vueTsx,
    );
    expect(statusOf(ported, 'Bad')).toBe('JSX member tag');
  });

  it('destructures defaulted body props when every defaulted key is overridden after the spread', () => {
    const files = {
      'index.tsx': [
        "import { View, type ViewProps } from 'react-native';",
        'type IProps = ViewProps & { accessible?: boolean; focusable?: boolean };',
        'export function Callout(props: IProps) {',
        '  const { accessible = false, focusable = false } = props;',
        '  return <View {...props} accessible={accessible} focusable={focusable} />;',
        '}',
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `maps-defaulted-spread-${target}`,
        files,
        target,
      );
      expect(statusOf(ported, 'Callout'), target).not.toBe(
        'props taken whole, not destructured',
      );
      expect(statusOf(ported, 'Callout'), target).toBe('ported');
    }
  });

  it('ignores value-less static type-declaration fields on class components', () => {
    const files = {
      'index.tsx': [
        "import * as React from 'react';",
        "import { View, type ViewProps } from 'react-native';",
        'export class Overlay extends React.Component<ViewProps> {',
        '  static Animated: unknown;',
        '  render() {',
        '    const { testID } = this.props;',
        '    return <View testID={testID} />;',
        '  }',
        '}',
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `maps-static-type-field-${target}`,
        files,
        target,
      );
      expect(statusOf(ported, 'Overlay'), target).not.toBe(
        'class component member Animated has no rule',
      );
      expect(statusOf(ported, 'Overlay'), target).toBe('ported');
    }
  });

  it('folds constructors with undefined field initializers and method bind statements', () => {
    const files = {
      'index.tsx': [
        "import * as React from 'react';",
        "import { View, type ViewProps } from 'react-native';",
        'export class MarkerBox extends React.Component<ViewProps> {',
        '  private marker: React.RefObject<View | null>;',
        '  private isFabric?: boolean = undefined;',
        '  constructor(props: ViewProps) {',
        '    super(props);',
        '    this.marker = React.createRef<View>();',
        '    this.ping = this.ping.bind(this);',
        '  }',
        '  ping() {',
        '    this.marker.current?.setNativeProps({});',
        '  }',
        '  render() {',
        '    const { testID } = this.props;',
        '    return <View testID={testID} ref={this.marker} />;',
        '  }',
        '}',
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `maps-ctor-bind-undef-${target}`,
        files,
        target,
      );
      expect(statusOf(ported, 'MarkerBox'), target).not.toBe(
        'class component member constructor has no rule',
      );
    }
  });

  it('attaches a local createRef box to a local getNativeComponent tag', () => {
    const files = {
      'index.tsx': [
        "import * as React from 'react';",
        "import { View, type ViewProps } from 'react-native';",
        'type NativeProps = ViewProps & { ref: React.RefObject<View | null> };',
        'export class CircleShape extends React.Component<ViewProps> {',
        '  getNativeComponent() { return View; }',
        "  private circle: NativeProps['ref'];",
        '  constructor(props: ViewProps) {',
        '    super(props);',
        '    this.circle = React.createRef<View>();',
        '  }',
        '  render() {',
        '    const { testID } = this.props;',
        '    const NativeCircle = this.getNativeComponent();',
        '    return <NativeCircle testID={testID} ref={this.circle} />;',
        '  }',
        '}',
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `maps-local-native-ref-${target}`,
        files,
        target,
      );
      expect(statusOf(ported, 'CircleShape'), target).toBe('ported');
      if (target === PORT_TARGET.angular)
        expect(typecheckPort(ported.outDir, target)).toEqual([]);
    }
  });

  it('unpacks defaulted entries of this.props beside a whole props spread', () => {
    const files = {
      'index.tsx': [
        "import * as React from 'react';",
        "import { View, type ViewProps } from 'react-native';",
        'type IProps = ViewProps & { stopPropagation?: boolean };',
        'export class MarkerItem extends React.Component<IProps> {',
        '  render() {',
        '    const { stopPropagation = false } = this.props;',
        '    return (',
        '      <View',
        '        {...this.props}',
        '        onPress={event => {',
        '          if (stopPropagation) event.stopPropagation();',
        '        }}',
        '      />',
        '    );',
        '  }',
        '}',
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `maps-defaulted-this-props-${target}`,
        files,
        target,
      );
      expect(statusOf(ported, 'MarkerItem'), target).not.toBe(
        'props taken whole, not destructured',
      );
      expect(statusOf(ported, 'MarkerItem'), target).toBe('ported');
    }
  });

  it('ports a static assignment of createAnimatedComponent on a component', () => {
    const files = {
      'index.tsx': [
        "import * as React from 'react';",
        "import { Animated, View, type ViewProps } from 'react-native';",
        'export class AnimatedTarget extends React.Component<ViewProps> {',
        '  render() {',
        '    return <View />;',
        '  }',
        '}',
        'AnimatedTarget.Animated = Animated.createAnimatedComponent(AnimatedTarget);',
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `maps-animated-static-${target}`,
        files,
        target,
      );
      expect(
        ported.entries.map(e => e.reason ?? '').join(' '),
        target,
      ).not.toContain('is no function of this module');
      expect(statusOf(ported, 'AnimatedTarget'), target).toBe('ported');
    }
  });

  it('folds sibling let values reassigned across branches into one memo', () => {
    const files = {
      'index.tsx': [
        "import * as React from 'react';",
        "import { View } from 'react-native';",
        'function fixImageProp(raw: string) { return { uri: raw }; }',
        'function normalizeBounds(b: string) { return { key: b }; }',
        'export function Overlay({ image, bounds, isFabric }: { image?: string; bounds?: string; isFabric: boolean }) {',
        '  let icon: { uri: string } | string | undefined = image;',
        '  let boundsParam: { key: string } | string | undefined = bounds;',
        '  if (isFabric) {',
        '    if (image) { icon = fixImageProp(image); }',
        '    if (bounds) { boundsParam = normalizeBounds(bounds); }',
        '  } else {',
        '    if (image) {',
        '      icon = fixImageProp(image);',
        '      if (typeof icon !== "string" && icon.uri) { icon = icon.uri; }',
        '    }',
        '  }',
        '  const id = typeof icon === "string" ? icon : icon?.uri ?? "none";',
        '  return <View testID={id} accessibilityLabel={String(boundsParam)} />;',
        '}',
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`maps-sibling-lets-${target}`, files, target);
      expect(statusOf(ported, 'Overlay'), target).toBe('ported');
    }
  });

  it('folds sibling let values in a class render from this.props', () => {
    const files = {
      'index.tsx': [
        "import * as React from 'react';",
        "import { View, type ViewProps } from 'react-native';",
        'declare function fixImage(raw: string): { uri: string };',
        'export class OverlayClass extends React.Component<ViewProps & { image?: string }> {',
        '  render() {',
        '    let image: { uri: string } | string | undefined = this.props.image;',
        '    let label: string | undefined = this.props.testID;',
        '    if (image) {',
        '      image = fixImage(image);',
        '      if (typeof image !== "string" && image.uri) { image = image.uri; }',
        '      if (image) { label = "icon"; }',
        '    }',
        '    return <View {...this.props} testID={label} accessibilityHint={String(image)} />;',
        '  }',
        '}',
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `maps-class-sibling-lets-${target}`,
        files,
        target,
      );
      expect(statusOf(ported, 'OverlayClass'), target).toBe('ported');
    }
  });

  it('retypes ElementRef<React.ComponentType> in non-React native commands', () => {
    const files = {
      'specs/NativeComponentSample.ts': [
        "import type { HostComponent } from 'react-native';",
        "import { codegenNativeComponent, codegenNativeCommands } from 'react-native';",
        'export interface SampleProps { title?: string }',
        'export interface NativeCommands {',
        '  redraw: (viewRef: React.ElementRef<React.ComponentType>) => void;',
        '  animate: (viewRef: React.ElementRef<React.ComponentType>) => void;',
        '}',
        'export const Commands = codegenNativeCommands<NativeCommands>({ supportedCommands: ["redraw", "animate"] });',
        "export default codegenNativeComponent<SampleProps>('RNSample') as HostComponent<SampleProps>;",
      ].join('\n'),
      'index.tsx': [
        "export { default as Sample } from './specs/NativeComponentSample';",
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`maps-native-cmd-ref-${target}`, files, target);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  }, 60_000);
});
