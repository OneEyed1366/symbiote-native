// A class over a class of the package, ported to Angular and mounted: an input redraws it
import '@angular/compiler';
import '../slow-compile.fixture';
import { Component, signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  mount,
  registerComposedComponent,
  unmount,
  type IHostInstance,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
  payloadOf,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../angular/aot-build';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

it('ports a kept class that provides context to its children', () => {
  const port = portSource(
    'angular-kept-provider',
    {
      'index.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      export const Context = React.createContext('fallback');
      class Base extends React.Component<{ children?: React.ReactNode }> {}
      export class Provider extends Base {
        render() { return <Context.Provider value="provided"><View>{this.props.children}</View></Context.Provider>; }
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Provider')).toBe('ported');
});
const SPEC = [
  "import type { HostComponent, ViewProps } from 'react-native';",
  "import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';",
  'export interface NativeProps extends ViewProps {}',
  "export default codegenNativeComponent<NativeProps>('KeptCircle') as HostComponent<NativeProps>;",
].join('\n');

const SHAPE = [
  "import { Component } from 'react';",
  'export default class Shape<P> extends Component<P> {',
  '  root: unknown = null;',
  '}',
].join('\n');

// As `Circle` of `react-native-svg`: a class that draws a native view from its props
const DOT = [
  "import KeptCircle from './KeptCircleNativeComponent';",
  "import Shape from './Shape';",
  'type IProps = { testID?: string; label?: string };',
  'export default class Dot extends Shape<IProps> {',
  '  render() {',
  '    return <KeptCircle testID={this.props.testID} accessibilityLabel={this.props.label} />;',
  '  }',
  '}',
].join('\n');

const TREE = `
  import { tags } from './tags';
  type ITree = { children: string[]; props: { testID: string } };
  export function Tree({ tree }: { tree: ITree | null }) {
    if (!tree) return null;
    const { props, children } = tree;
    const Selected = tags.group;
    return <Selected {...props}>{children}</Selected>;
  }
`;

const GROUP = `
  import Shape from './Shape';
  import Circle from './KeptCircleNativeComponent';
  type IGroup = { testID?: string; children?: string[] };
  export default class Group extends Shape<IGroup> {
    render() {
      return <Circle testID={this.props.testID} accessibilityLabel={this.props.children?.join(':')} />;
    }
  }
`;

const NESTED = `
  import Shape from './Shape';
  import Circle from './KeptCircleNativeComponent';
  type IProps = {
    label: string;
    report: (event: string) => void;
    observe?: (node: unknown) => void;
    leafRef?: (instance: unknown) => void;
  };
  export class Leaf extends Shape<IProps> {
    initial = this.props.label;
    componentDidMount() { this.props.report('mounted'); }
    componentWillUnmount() { this.props.report('removed'); }
    render() {
      return <Circle ref={this.props.observe} testID="nested" accessibilityLabel={this.initial + ':' + this.props.label} />;
    }
  }
  export class Frame extends Shape<IProps> {
    render() {
      if (this.props.label === 'pair' || this.props.label === 'swapped') {
        const pair = [
          <Leaf key="a" label="a" report={(event: string) => this.props.report('a:' + event)} />,
          <Leaf key="b" label="b" report={(event: string) => this.props.report('b:' + event)} />,
        ];
        return <Circle testID="frame">{this.props.label === 'swapped' ? pair.reverse() : pair}</Circle>;
      }
      return <Circle testID="frame">{[<Leaf key="leaf" {...this.props} ref={this.props.leafRef} />]}</Circle>;
    }
  }
`;

const ported = portSource(
  'angular-kept-class',
  {
    'index.ts':
      "export { default as Dot } from './Dot'; export { Tree } from './Tree'; export { Frame } from './Nested';",
    'Nested.tsx': NESTED,
    'Tree.tsx': TREE,
    'Group.tsx': GROUP,
    'tags.ts': `import Group from './Group'; export const tags = { group: Group };`,
    'Dot.tsx': DOT,
    'Shape.tsx': SHAPE,
    'KeptCircleNativeComponent.ts': SPEC,
  },
  PORT_TARGET.angular,
);
const aotDir = `${ported.outDir}-aot`;
const isPorted = statusOf(ported, 'Dot') === 'ported';
if (isPorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
vi.doMock(`${aotDir}/KeptCircleNativeComponent.js`, () => ({
  default: 'KeptCircle',
}));
const { Dot, Tree, Frame } = isPorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : { Dot: class {}, Tree: class {}, Frame: class {} };
const report = vi.fn();
const observe = vi.fn<(node: IHostInstance | null) => void>();
const showFrame = signal(false);
const leafRef = signal<((instance: unknown) => void) | undefined>(undefined);

const ROOT_TAG = 90_778;
const fabric = installRecordingFabric();
const label = signal('first');

@Component({
  selector: 'dot-app',
  standalone: true,
  imports: [Dot, Tree, Frame],
  template: `
    @if (showFrame()) {
      <Frame
        [label]="label()"
        [report]="report"
        [observe]="observe"
        [leafRef]="leafRef()"
      ></Frame>
    }
    <Tree
      [tree]="
        label() === 'first'
          ? null
          : { props: { testID: 'group' }, children: ['a', label()] }
      "
    />
    <Dot
      testID="forwarded"
      [forwardedProps]="{ testID: 'overridden', label: label() }"
    />
    <Dot testID="dot" [label]="label()" />
  `,
})
class DotApp {
  readonly showFrame = showFrame;
  readonly report = report;
  readonly observe = observe;
  readonly leafRef = leafRef;
  readonly label = label;
}
registerComposedComponent('dot-app');

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

beforeEach(async () => {
  showFrame.set(false);
  report.mockClear();
  observe.mockClear();
  leafRef.set(undefined);
  label.set('first');
  fabric.reset();
  mount(ROOT_TAG, DotApp);
  await tick();
  await tick();
});
afterEach(() => unmount(ROOT_TAG));

const drawn = (): Record<string, unknown> | undefined => {
  const nodes = fabric.findAll(
    each => each.viewName === 'KeptCircle' && each.props.testID === 'dot',
  );
  const last = nodes.at(-1);
  return last === undefined ? undefined : payloadOf(last.handle);
};

describe('a class over a class of the package, in an angular port', () => {
  it('is reported as ported', () => {
    expect(statusOf(ported, 'Dot')).toBe('ported');
  });

  it('draws what `render` hands back, from the inputs', () => {
    expect(drawn()).toEqual(
      expect.objectContaining({ testID: 'dot', accessibilityLabel: 'first' }),
    );
  });

  it('keeps a nested class under a native view until the parent leaves', async () => {
    expect(statusOf(ported, 'Frame')).toBe('ported');
    showFrame.set(true);
    await tick();
    await tick();
    const leaf = fabric.find(node => node.props.testID === 'nested');
    if (!leaf) throw new Error('missing nested leaf');
    expect(payloadOf(leaf.handle).accessibilityLabel).toBe('first:first');
    label.set('next');
    await tick();
    await tick();
    expect(payloadOf(leaf.handle).accessibilityLabel).toBe('first:next');
    showFrame.set(false);
    await tick();
    await tick();
    expect(report.mock.calls).toEqual([['mounted'], ['removed']]);
  });

  it('keeps the class instance across ref changes and releases each ref once', async () => {
    const cleanup = vi.fn();
    const first = vi.fn((_instance: unknown) => cleanup);
    leafRef.set(first);
    showFrame.set(true);
    await tick();
    await tick();
    const instance = first.mock.calls[0]?.[0];
    expect(instance).toMatchObject({ initial: 'first' });
    label.set('next');
    await tick();
    expect(first).toHaveBeenCalledTimes(1);
    const second = vi.fn();
    leafRef.set(second);
    await tick();
    expect(cleanup).toHaveBeenCalledTimes(1);
    expect(second.mock.calls[0]?.[0]).toBe(instance);
    showFrame.set(false);
    await tick();
    expect(second.mock.calls).toEqual([[instance], [null]]);
    expect(first).toHaveBeenCalledTimes(1);
  });

  it('sets and clears the native ref drawn by a nested class', async () => {
    showFrame.set(true);
    await tick();
    await tick();
    expect(observe).toHaveBeenCalledTimes(1);
    const instance = observe.mock.calls[0]?.[0];
    if (!instance) throw new Error('missing native ref');
    const leaf = fabric.find(
      node => node.viewName === 'KeptCircle' && node.props.testID === 'nested',
    );
    if (!leaf) throw new Error('missing nested leaf');
    expect(instance).toBe(leaf.handle);
    const tree = createLiveTree(fabric);
    expect(
      tree.findLive(tree.appRoot(), node => node.handle === instance)?.handle,
    ).toBe(instance);
    label.set('next');
    await tick();
    await tick();
    expect(observe.mock.calls).toEqual([[instance]]);
    instance.setNativeProps({ accessibilityLabel: 'imperative' });
    await tick();
    expect(payloadOf(leaf.handle).accessibilityLabel).toBe('imperative');
    showFrame.set(false);
    await tick();
    await tick();
    expect(observe.mock.calls).toEqual([[instance], [null]]);
  });

  it('mounts siblings in source order and removes both before mounting their replacement', async () => {
    label.set('pair');
    showFrame.set(true);
    await tick();
    await tick();
    expect(report.mock.calls).toEqual([['a:mounted'], ['b:mounted']]);
    label.set('single');
    await tick();
    await tick();
    expect(report.mock.calls.slice(2)).toEqual([
      ['a:removed'],
      ['b:removed'],
      ['mounted'],
    ]);
  });

  it('moves the Fabric handles of keyed classes when their order changes', async () => {
    label.set('pair');
    showFrame.set(true);
    await tick();
    await tick();
    const frame = fabric.find(
      node => node.viewName === 'KeptCircle' && node.props.testID === 'frame',
    );
    if (!frame) throw new Error('missing frame');
    const tree = createLiveTree(fabric);
    const children = () => tree.nodeOf(frame.handle).children;
    const before = children();
    expect(before.map(node => node.payload.accessibilityLabel)).toEqual([
      'a:a',
      'b:b',
    ]);
    label.set('swapped');
    await tick();
    await tick();
    const after = children();
    expect(after.map(node => node.payload.accessibilityLabel)).toEqual([
      'b:b',
      'a:a',
    ]);
    expect(after[0]?.handle).toBe(before[1]?.handle);
    expect(after[1]?.handle).toBe(before[0]?.handle);
    expect(report.mock.calls).toEqual([['a:mounted'], ['b:mounted']]);
  });

  it('passes stored children to a local tag from a component table', async () => {
    expect(statusOf(ported, 'Tree')).toBe('ported');
    const group = () =>
      fabric.find(
        node => node.viewName === 'KeptCircle' && node.props.testID === 'group',
      );
    expect(group()).toBeUndefined();
    label.set('b');
    await tick();
    await tick();
    const circle = group();
    if (!circle) throw new Error('missing group');
    expect(payloadOf(circle.handle).accessibilityLabel).toBe('a:b');
    label.set('c');
    await tick();
    await tick();
    expect(payloadOf(circle.handle).accessibilityLabel).toBe('a:c');
  });

  it('updates forwarded props without replacing explicit inputs', async () => {
    const circle = fabric.find(
      node =>
        node.viewName === 'KeptCircle' && node.props.testID === 'forwarded',
    );
    if (!circle) throw new Error('missing forwarded circle');
    expect(payloadOf(circle.handle).accessibilityLabel).toBe('first');
    label.set('updated');
    await tick();
    await tick();
    expect(payloadOf(circle.handle)).toMatchObject({
      testID: 'forwarded',
      accessibilityLabel: 'updated',
    });
  });

  it('draws again when an input changes', async () => {
    label.set('second');
    await tick();
    await tick();

    expect(drawn()).toEqual(
      expect.objectContaining({ accessibilityLabel: 'second' }),
    );
  });
});
