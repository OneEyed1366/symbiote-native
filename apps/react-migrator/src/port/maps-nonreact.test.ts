import '../slow-compile.fixture';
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

  it('keeps constructor-initialized state and refs on a class component', () => {
    const source = `
import React, { createRef } from 'react';
import { View } from 'react-native';
type Props = { testID?: string };
type State = { ready: boolean };
export class MapView extends React.Component<Props, State> {
  private map = React.createRef<View>();
  private other: React.RefObject<View | null>;
  constructor(props: Props) {
    super(props);
    this.other = createRef<View>();
    this.state = { ready: false };
  }
  render() { return <View testID={this.props.testID} ref={this.state.ready ? this.other : this.map} />; }
}`;
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(
        `maps-state-ref-${target}`,
        { 'index.tsx': source },
        target,
      );
      expect(statusOf(ported, 'MapView'), target).toBe('ported');
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  }, 30_000);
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
        'type BaseProps = { testID?: string };',
        'type NativeProps = BaseProps & { ref: React.RefObject<View | null> };',
        'export class CircleShape extends React.Component<BaseProps> {',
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
        '        onTouchStart={event => {',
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
      if (target === PORT_TARGET.vueSfc || target === PORT_TARGET.svelte)
        expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  }, 30_000);

  it('preserves the forwarded handle of a factory returning a native view', () => {
    const files = {
      'index.tsx': `
import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { View, type ViewProps } from 'react-native';
export function makeBox(Host: React.ComponentType<ViewProps>) {
  return forwardRef<{ focus(): void }, ViewProps>((props, ref) => {
    const box = useRef<React.ElementRef<typeof View>>(null);
    useImperativeHandle(ref, () => ({ focus() { box.current?.focus(); } }));
    return <Host {...props} ref={box} />;
  });
}`,
    };
    for (const target of [PORT_TARGET.solid, PORT_TARGET.svelte]) {
      const ported = portSource(`maps-factory-handle-${target}`, files, target);
      expect(statusOf(ported, 'makeBox'), target).toBe('ported');
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  }, 30_000);

  it('preserves an animated static read through a decorated default export', () => {
    const files = {
      'index.ts':
        "import Item from './Item'; export const AnimatedItem = Item.Animated;",
      'Item.tsx': `
import React from 'react';
import { Animated, View } from 'react-native';
function decorate<T>(component: T): T { return component; }
export class Item extends React.Component {
  static Animated: Animated.AnimatedComponent<typeof Item>;
  render() { return <View />; }
}
Item.Animated = Animated.createAnimatedComponent(Item);
export default decorate(Item);
`,
    };
    for (const target of [
      PORT_TARGET.vueTsx,
      PORT_TARGET.solid,
      PORT_TARGET.svelte,
    ]) {
      const ported = portSource(
        `maps-decorated-static-${target}`,
        files,
        target,
      );
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  }, 30_000);

  it('types an animated static on a stateful class through the target adapter', () => {
    const source = `
import React from 'react';
import { type Animated, Animated as RNAnimated, View } from 'react-native';
type Props = { label?: string };
export class Item extends React.Component<Props> {
  static Animated: Animated.AnimatedComponent<typeof Item>;
  state = { ready: true };
  render() { return <View />; }
}
export const AnimatedItem = RNAnimated.createAnimatedComponent(Item);
Item.Animated = AnimatedItem;
`;
    for (const target of [
      PORT_TARGET.vueSfc,
      PORT_TARGET.vueTsx,
      PORT_TARGET.solid,
      PORT_TARGET.svelte,
    ]) {
      const ported = portSource(
        `maps-stateful-animated-${target}`,
        { 'index.tsx': source },
        target,
      );
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  }, 30_000);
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

  it('ports indexed keys on mapped Solid component children', () => {
    const files = {
      'index.tsx': `
import React from 'react';
import { View, type ViewProps } from 'react-native';
function Item(props: ViewProps) { return <View {...props} />; }
export function List({ values }: { values: string[] }) {
  return <>{values.map((value, index) => <Item key={index}>{value}</Item>)}</>;
}`,
    };
    const ported = portSource('maps-solid-map-key', files, PORT_TARGET.solid);
    expect(statusOf(ported, 'List')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.solid)).toEqual([]);
  }, 30_000);

  it('keeps the indexed children type inherited from a native view', () => {
    const files = {
      'index.ts':
        "export type { MarkerProps } from './Marker'; export type Child = import('./Marker').MarkerProps['children'];",
      'Marker.tsx': `
import { View, type ViewProps } from 'react-native';
export type MarkerProps = ViewProps & { label?: string };
export function Marker(props: MarkerProps) { return <View {...props} />; }
`,
    };
    for (const target of [PORT_TARGET.vueSfc, PORT_TARGET.vueTsx]) {
      const ported = portSource(`maps-children-type-${target}`, files, target);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  }, 30_000);

  it('types an imported host component alias inside a ref as a host instance', () => {
    const files = {
      'native.ts':
        "import type { HostComponent } from 'react-native'; export type NativeView = HostComponent<{ testID?: string }> ",
      'index.ts': `
import type { NativeView } from './native';
export function send(box: React.RefObject<NativeView | null>) {
  const target: React.ElementRef<React.ComponentType> | null = box.current;
  return target;
}`,
    };
    for (const target of [
      PORT_TARGET.vueSfc,
      PORT_TARGET.vueTsx,
      PORT_TARGET.solid,
      PORT_TARGET.svelte,
    ]) {
      const ported = portSource(
        `maps-imported-host-box-${target}`,
        files,
        target,
      );
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  }, 30_000);

  it('retypes boxed native command targets to the adapter host instance', () => {
    const files = {
      'index.ts': `
import type { HostComponent } from 'react-native';
import { codegenNativeCommands } from 'react-native';
type NativeView = HostComponent<{ id?: string }>;
interface Commands { redraw(view: NonNullable<React.RefObject<NativeView>['current']>): void }
const commands = codegenNativeCommands<Commands>({ supportedCommands: ['redraw'] });
export { commands };
export function redraw(view: React.ElementRef<React.ComponentType>) { commands.redraw(view); }
`,
    };
    for (const target of NON_REACT_TARGETS.filter(
      each => each !== PORT_TARGET.angular,
    )) {
      const ported = portSource(`maps-boxed-command-${target}`, files, target);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  }, 30_000);

  it('keeps an explicitly declared host ref distinct from an inherited view ref', () => {
    const files = {
      'index.ts': `
import type * as React from 'react';
import { requireNativeComponent, type View, type ViewProps } from 'react-native';
export const nativeView = requireNativeComponent('RNExample');
type Base = ViewProps & { label?: string };
export type NativeProps = Omit<Base, 'label'> & { ref: React.RefObject<View | null> };
export function props(ref: React.RefObject<View | null>): NativeProps { return { ref }; }
`,
    };
    for (const target of [
      PORT_TARGET.vueSfc,
      PORT_TARGET.vueTsx,
      PORT_TARGET.solid,
    ]) {
      const ported = portSource(
        `maps-inherited-view-ref-${target}`,
        files,
        target,
      );
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  }, 30_000);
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

  it('lowers prototype-set class fields without ref boxes or unused locals', () => {
    const files = {
      'decorate.ts': [
        "import * as React from 'react';",
        "import type { HostComponent } from 'react-native';",
        "export type Provider = 'default' | 'google';",
        "export const ProviderContext = React.createContext<Provider>('default');",
        'export type NativeComponent<H = unknown> = HostComponent<H> | (() => null);',
        'export default function decorateMap<T>(c: T): T { return c; }',
      ].join('\n'),
      'index.tsx': [
        "import * as React from 'react';",
        "import { View } from 'react-native';",
        "import decorateMap, { type ProviderContext, type NativeComponent } from './decorate';",
        'type BaseProps = { testID?: string };',
        'type NativeProps = BaseProps & { ref: React.RefObject<View | null> };',
        'export class CircleShape extends React.Component<BaseProps> {',
        '  context!: React.ContextType<typeof ProviderContext>;',
        '  getNativeComponent!: () => NativeComponent<NativeProps>;',
        '  getMapManagerCommand!: (name: string) => string;',
        '  getUIManagerCommand!: (name: string) => number;',
        "  private circle: NativeProps['ref'];",
        '  constructor(props: BaseProps) {',
        '    super(props);',
        '    this.circle = React.createRef<View>();',
        '  }',
        '  setNativeProps(props: Partial<NativeProps>) {',
        '    this.circle.current?.setNativeProps(props);',
        '  }',
        '  render() {',
        '    const NativeCircle = this.getNativeComponent();',
        '    return <NativeCircle {...this.props} ref={this.circle} />;',
        '  }',
        '}',
        'export default decorateMap(CircleShape);',
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`maps-proto-fields-${target}`, files, target);
      expect(statusOf(ported, 'CircleShape'), target).toBe('ported');
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  }, 60_000);

  it.each([PORT_TARGET.vueTsx, PORT_TARGET.solid, PORT_TARGET.svelte])(
    'renders a dynamically chosen native view and forwards its host ref on %s',
    target => {
      const files = {
        'native.ts': `import type { HostComponent } from 'react-native';
export type NativeComponent<P> = HostComponent<P> | (() => null);`,
        'index.tsx': `import * as React from 'react';
import { View } from 'react-native';
import type { NativeComponent } from './native';
type Props = { label?: string };
type NativeProps = Props & { ref: React.RefObject<View | null> };
export class Marker extends React.Component<Props> {
  getNativeComponent!: () => NativeComponent<NativeProps>;
  marker = React.createRef<View>();
  render() { const Native = this.getNativeComponent(); return <Native {...this.props} ref={this.marker} />; }
}`,
      };
      const ported = portSource(`maps-dynamic-native-${target}`, files, target);
      expect(statusOf(ported, 'Marker')).toBe('ported');
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    },
    30_000,
  );
  it('preserves the event type of inline handlers moved into a template script', () => {
    const files = {
      'index.tsx': `
import * as React from 'react';
import { View, type GestureResponderEvent } from 'react-native';
type Props = { onPress?: (event: GestureResponderEvent) => void };
export function Marker({ onPress }: Props) {
  return <View onPress={event => { event.stopPropagation(); onPress?.(event); }} />;
}`,
    };
    for (const target of [PORT_TARGET.vueSfc, PORT_TARGET.svelte]) {
      const ported = portSource(`maps-inline-event-${target}`, files, target);
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  }, 30_000);
  it('types a referenced class context field from the createContext value type', () => {
    const files = {
      'sharedTypes.ts': "export type Provider = 'default' | 'google';",
      'theme.ts': [
        "import * as React from 'react';",
        "import type { Provider } from './sharedTypes';",
        'export const ThemeContext = React.createContext<Provider>(undefined as never);',
      ].join('\n'),
      'index.tsx': [
        "import * as React from 'react';",
        "import { View } from 'react-native';",
        "import { type ThemeContext } from './theme';",
        'export class Badge extends React.Component<{ label?: string }> {',
        '  context!: React.ContextType<typeof ThemeContext>;',
        '  render() {',
        "    return <View testID={this.context === 'default' ? 'd' : 'g'} />;",
        '  }',
        '}',
      ].join('\n'),
    };
    for (const target of NON_REACT_TARGETS) {
      const ported = portSource(`maps-context-type-${target}`, files, target);
      expect(statusOf(ported, 'Badge'), target).toBe('ported');
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  }, 60_000);

  it('ports an Angular fragment of mapped component lists', () => {
    const files = {
      'index.tsx': [
        "import * as React from 'react';",
        "import { View } from 'react-native';",
        'const Row = (props: { label: string }) => <View testID={props.label} />;',
        'export function GeoList({ items }: { items: string[] }) {',
        '  return (',
        '    <React.Fragment>',
        '      {items.map((item, index) => {',
        '        const label = item.toUpperCase();',
        '        return <Row key={index} label={label} />;',
        '      })}',
        '    </React.Fragment>',
        '  );',
        '}',
      ].join('\n'),
    };
    const ported = portSource(
      'maps-angular-map-fragment',
      files,
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'GeoList')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  }, 60_000);

  it('lowers block-body mapped component lists in vue-sfc and svelte templates', () => {
    const files = {
      'index.tsx': [
        "import * as React from 'react';",
        "import { View } from 'react-native';",
        'const Row = (props: { label: string; onPress?: () => void }) => <View testID={props.label} />;',
        'export function GeoList({ items, onPick }: { items: string[]; onPick?: (item: string) => void }) {',
        '  return (',
        '    <React.Fragment>',
        '      {items.map((item, index) => {',
        '        const label = item.toUpperCase();',
        '        return <Row key={index} label={label} onPress={() => onPick && onPick(item)} />;',
        '      })}',
        '    </React.Fragment>',
        '  );',
        '}',
      ].join('\n'),
    };
    for (const target of [PORT_TARGET.vueSfc, PORT_TARGET.svelte]) {
      const ported = portSource(`maps-map-list-${target}`, files, target);
      expect(statusOf(ported, 'GeoList'), target).toBe('ported');
      expect(typecheckPort(ported.outDir, target), target).toEqual([]);
    }
  }, 60_000);

  it('retypes ElementRef over a union of NativeComponent* specs in vue-sfc and vue-tsx', () => {
    const files = {
      'index.ts':
        "export { default as createFabricMap } from './createFabricMap';",
      'specs/NativeComponentMapView.ts': [
        "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
        'export type MapProps = { testID?: string };',
        'export const Commands = { fit: (_ref: unknown) => {} };',
        "export default codegenNativeComponent<MapProps>('RNMapsMapView');",
      ].join('\n'),
      'specs/NativeComponentGoogleMapView.ts': [
        "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
        'export type GoogleMapProps = { testID?: string };',
        'export const Commands = { fit: (_ref: unknown) => {} };',
        "export default codegenNativeComponent<GoogleMapProps>('RNMapsGoogleMapView');",
      ].join('\n'),
      'createFabricMap.tsx': [
        "import React, { forwardRef, useImperativeHandle, useRef } from 'react';",
        "import FabricMapView, { Commands as FabricCommands, type MapProps } from './specs/NativeComponentMapView';",
        "import GoogleMapView, { Commands as GoogleCommands, type GoogleMapProps } from './specs/NativeComponentGoogleMapView';",
        'export type MapViewProps = MapProps | GoogleMapProps;',
        'export interface FabricMapHandle { fit: () => void; }',
        'const createFabricMap = (',
        '  ViewComponent: typeof GoogleMapView | typeof FabricMapView,',
        '  Commands: typeof FabricCommands | typeof GoogleCommands,',
        ') => {',
        '  return forwardRef<FabricMapHandle | null, MapViewProps>((props, ref) => {',
        '    const fabricRef = useRef<React.ElementRef<typeof GoogleMapView | typeof FabricMapView>>(null);',
        '    useImperativeHandle(ref, () => ({',
        '      fit() {',
        '        if (fabricRef.current) Commands.fit(fabricRef.current);',
        '      },',
        '    }));',
        '    return <ViewComponent {...props} ref={fabricRef} />;',
        '  });',
        '};',
        'export default createFabricMap;',
      ].join('\n'),
    };
    for (const target of [
      PORT_TARGET.vueSfc,
      PORT_TARGET.vueTsx,
      PORT_TARGET.solid,
      PORT_TARGET.svelte,
    ]) {
      const ported = portSource(`maps-fabric-ref-${target}`, files, target);
      expect(statusOf(ported, 'createFabricMap'), target).toBe('ported');
    }
  }, 60_000);
});
