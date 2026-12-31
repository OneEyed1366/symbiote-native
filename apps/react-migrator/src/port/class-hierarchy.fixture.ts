// The shape of `react-native-svg`: a base in its own file, and an element that draws through `this`
const SHAPE = [
  "import { Component } from 'react';",
  // The mixin of upstream reads `state`, which every React component has
  'const touchable = (target: { state: unknown }) => {',
  '  Object.assign(target, { press: () => Reflect.get(Reflect.get(target, "props"), "onPress") });',
  '};',
  'export default class Shape<P> extends Component<P> {',
  '  root: unknown = null;',
  '  constructor(props: P) {',
  '    super(props);',
  '    touchable(this);',
  '  }',
  '  refMethod = (instance: unknown) => {',
  '    this.root = instance;',
  '  };',
  '}',
].join('\n');

const CIRCLE = [
  "import * as React from 'react';",
  "import KeptCircle from './KeptCircleNativeComponent';",
  "import Shape from './Shape';",
  'type IProps = {',
  '  testID?: string;',
  '  name?: string;',
  '  cx?: number;',
  '  onPress?: () => string;',
  '  onDraw?: () => void;',
  '  children?: unknown;',
  '};',
  'const extract = (instance: object, props: IProps) => ({',
  '  testID: props.testID,',
  "  nativeID: 'root' in instance ? 'kept' : 'lost',",
  '});',
  'export default class Circle extends Shape<IProps> {',
  "  static displayName = 'Circle';",
  "  static defaultProps: React.ComponentProps<typeof Circle> = { name: 'none', cx: 0 };",
  '  render() {',
  '    const { props } = this;',
  '    const { cx, name, children } = props;',
  '    props.onDraw?.();',
  '    const drawn = { ...extract(this, props), accessibilityLabel: `${name}:${cx}` };',
  '    return (',
  '      <KeptCircle ref={this.refMethod as (instance: object | null) => void} {...drawn}>',
  '        {children}',
  '      </KeptCircle>',
  '    );',
  '  }',
  '}',
].join('\n');

const SPEC = [
  "import type { HostComponent, ViewProps } from 'react-native';",
  "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
  'export interface NativeProps extends ViewProps {}',
  "export default codegenNativeComponent<NativeProps>('KeptCircle') as HostComponent<NativeProps>;",
].join('\n');

// An inline `ref` arrow and the whole props spread on, the other two shapes of upstream
const DOT = [
  "import KeptCircle from './KeptCircleNativeComponent';",
  "import Shape from './Shape';",
  // Drawn and extended at once, as `G` of upstream, with an heir that has no render of its own
  'export default class Dot<P> extends Shape<{ testID?: string } & P> {',
  '  render() {',
  '    return <KeptCircle ref={(ref) => this.refMethod(ref)} {...this.props} />;',
  '  }',
  '}',
  'export class Speck extends Dot<object> {}',
].join('\n');

const RING = [
  "import KeptCircle from './KeptCircleNativeComponent';",
  "import Base from './Dot';",
  'export default class Ring extends Base<{ label?: string }> {',
  '  render() {',
  '    return <KeptCircle testID={this.props.testID} accessibilityLabel={this.props.label} />;',
  '  }',
  '}',
].join('\n');

// As `Polygon` of upstream: draws another kept class, hands its props on, types `ref` by it
const HALO = [
  "import Dot from './Dot';",
  "import Shape from './Shape';",
  'export default class Halo extends Shape<{ testID?: string }> {',
  '  render() {',
  '    return <Dot ref={this.refMethod as (instance: Dot<object> | null) => void} {...this.props} />;',
  '  }',
  '}',
].join('\n');

// As `TextPath` of upstream: another kept class drawn with the children written under it
const WRAP = [
  "import Dot from './Dot';",
  "import Shape from './Shape';",
  'export default class Wrap extends Shape<{ testID?: string; children?: unknown }> {',
  '  render() {',
  '    return <Dot testID={this.props.testID}>{this.props.children}</Dot>;',
  '  }',
  '}',
].join('\n');

// As `Stop` of upstream: it knows its parent as a React instance and asks it to draw again
const TICKER = [
  "import { Component } from 'react';",
  "import Shape from './Shape';",
  'export interface ITickerProps {',
  '  testID?: string;',
  '  parent?: Component;',
  '}',
  'export default class Ticker extends Shape<ITickerProps> {',
  '  ticks = 0;',
  // As `findNodeHandle(this.root as Component)` of `Svg`
  '  self(): Component {',
  '    return this as Component;',
  '  }',
  '  tick() {',
  '    this.props.parent?.forceUpdate();',
  '    this.ticks += 1;',
  '    this.forceUpdate();',
  '  }',
  '  render() {',
  '    return <view testID={this.props.testID} accessibilityLabel={`${this.ticks}`} />;',
  '  }',
  '}',
].join('\n');

export type ITickerHandle = { tick: () => void };

// As `Svg` of upstream: markup under the root, a kept class among it
const FRAME = [
  "import Shape from './Shape';",
  "import Ticker from './Ticker';",
  'type IFrameProps = { testID?: string; label?: string; children?: unknown };',
  'export default class Frame extends Shape<IFrameProps> {',
  '  ticker: Ticker | null = null;',
  '  hold = (instance: Ticker | null) => {',
  '    this.ticker = instance;',
  '  };',
  '  render() {',
  '    const { testID, label, children } = this.props;',
  '    return (',
  '      <view testID={testID} accessibilityLabel={label}>',
  '        <Ticker testID={`${testID}-ticker`} ref={this.hold} />',
  '        <view testID={`${testID}-body`}>{children}</view>',
  '      </view>',
  '    );',
  '  }',
  '}',
].join('\n');

export type IFrameHandle = { ticker: ITickerHandle | null };

// As `FeDropShadow` of upstream: a fragment at the root, in both spellings
const PAIR = [
  "import * as React from 'react';",
  "import Shape from './Shape';",
  'export default class Pair extends Shape<{ testID?: string }> {',
  '  render() {',
  '    const { testID } = this.props;',
  '    return (',
  '      <React.Fragment>',
  '        <view testID={`${testID}-first`} />',
  '        <>',
  '          <view testID={`${testID}-second`} />',
  '        </>',
  '      </React.Fragment>',
  '    );',
  '  }',
  '}',
].join('\n');

// As `SvgFromUri` of upstream: no base of the package, but a state and the three moments of a life
const LOADER = [
  "import * as React from 'react';",
  'type ILoaderProps = {',
  '  testID: string;',
  '  source: string;',
  '  onLoad?: (source: string) => void;',
  '  onGone?: () => void;',
  '};',
  'export default class Loader extends React.Component<ILoaderProps, { value: string }> {',
  "  state = { value: 'empty' };",
  '  componentDidMount() {',
  '    this.load(this.props.source);',
  '  }',
  '  componentDidUpdate(prevProps: { source: string }) {',
  '    if (this.props.source !== prevProps.source) this.load(this.props.source);',
  '  }',
  '  componentWillUnmount() {',
  '    this.props.onGone?.();',
  '  }',
  '  load(source: string) {',
  '    this.setState({ value: `loaded-${source}` });',
  '    this.props.onLoad?.(source);',
  '  }',
  '  render() {',
  '    return <view testID={this.props.testID} accessibilityLabel={this.state.value} />;',
  '  }',
  '}',
].join('\n');

export const HIERARCHY = {
  'Loader.tsx': LOADER,
  'Wrap.tsx': WRAP,
  'Ticker.tsx': TICKER,
  'Frame.tsx': FRAME,
  'Pair.tsx': PAIR,
  'index.ts': [
    "export { default as Pair } from './Pair';",
    "export { default as Loader } from './Loader';",
    "export { default as Frame } from './Frame';",
    "export { default as Ticker } from './Ticker';",
    "export { default as Wrap } from './Wrap';",
    "export { default as Circle } from './Circle';",
    "export { default as Dot, Speck } from './Dot';",
    "export { default as Ring } from './Ring';",
    "export { default as Halo } from './Halo';",
  ].join('\n'),
  'Halo.tsx': HALO,
  'Dot.tsx': DOT,
  'Ring.tsx': RING,
  'Circle.tsx': CIRCLE,
  'Shape.tsx': SHAPE,
  'KeptCircleNativeComponent.ts': SPEC,
};

// Its render is portable, a static of it is not: the whole class must go
const REFUSED = [
  "import * as React from 'react';",
  "import Shape from './Shape';",
  'export default class Counted extends Shape<{ testID?: string }> {',
  '  static check = () => React.startTransition(() => undefined);',
  '  render() {',
  '    return <view {...this.props} />;',
  '  }',
  '}',
].join('\n');

export const REFUSED_HIERARCHY = {
  'index.ts': "export { default as Counted } from './Counted';",
  'Counted.tsx': REFUSED,
  'Shape.tsx': SHAPE,
};

export type IKeptHandle = { root: unknown; press: () => unknown };
