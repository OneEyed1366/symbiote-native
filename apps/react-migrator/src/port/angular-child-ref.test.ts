// A ref on a ported component child hands out that child, whose handle the parent then calls
import '@angular/compiler';
import '../slow-compile.fixture';
import { Component, ViewChild } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { buildAngularPort } from '../angular/aot-build';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const INNER = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'export type InnerHandle = { ping: () => void };',
  'type InnerProps = { onPing?: () => void };',
  'export const Inner = React.forwardRef<InnerHandle, InnerProps>(function Inner({ onPing }, ref) {',
  '  React.useImperativeHandle(ref, () => ({ ping: () => onPing?.() }));',
  '  return <View testID="inner" />;',
  '});',
].join('\n');

// The shape of `Picker`: the parent keeps a box for its child and calls through it
const OUTER = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  "import { Inner } from './Inner';",
  "import type { InnerHandle } from './Inner';",
  'type OuterProps = { onPing?: () => void };',
  'export const Outer = React.forwardRef<InnerHandle, OuterProps>(function Outer({ onPing }, ref) {',
  '  const box = React.useRef<InnerHandle>(null);',
  '  React.useImperativeHandle(ref, () => ({ ping: () => box.current?.ping() }));',
  '  return (',
  '    <View>',
  '      <Inner ref={box} onPing={onPing} />',
  '    </View>',
  '  );',
  '});',
].join('\n');

// The same, with the child as the root itself
const ROOTED = [
  "import * as React from 'react';",
  "import { Inner } from './Inner';",
  "import type { InnerHandle } from './Inner';",
  'type RootedProps = { onPing?: () => void };',
  'export const Rooted = React.forwardRef<InnerHandle, RootedProps>(function Rooted({ onPing }, ref) {',
  '  const box = React.useRef<InnerHandle>(null);',
  '  React.useImperativeHandle(ref, () => ({ ping: () => box.current?.ping() }));',
  '  return <Inner ref={box} onPing={onPing} />;',
  '});',
].join('\n');

const ported = portSource(
  'angular-child-ref',
  {
    'index.ts':
      "export * from './Inner';\nexport * from './Outer';\nexport * from './Rooted';",
    'Inner.tsx': INNER,
    'Outer.tsx': OUTER,
    'Rooted.tsx': ROOTED,
  },
  PORT_TARGET.angular,
);
const aotDir = `${ported.outDir}-aot`;
const isPorted =
  statusOf(ported, 'Outer') === 'ported' &&
  statusOf(ported, 'Rooted') === 'ported';
if (isPorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
const { Outer, Rooted } = isPorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : { Outer: class {}, Rooted: class {} };

const ROOT_TAG = 90_708;
installRecordingFabric();
const pings: number[] = [];
type IPing = { ping(): void };
let outer: IPing | undefined;
let rooted: IPing | undefined;

@Component({
  selector: 'outer-ref-app',
  standalone: true,
  imports: [Outer, Rooted],
  template: `<Outer [onPing]="onPing" /><Rooted [onPing]="onPing" />`,
})
class OuterApp {
  @ViewChild(Outer) set outerRef(value: IPing | undefined) {
    outer = value;
  }
  @ViewChild(Rooted) set rootedRef(value: IPing | undefined) {
    rooted = value;
  }
  readonly onPing = (): void => {
    pings.push(pings.length);
  };
}
registerComposedComponent('outer-ref-app');

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

beforeEach(async () => {
  pings.length = 0;
  outer = undefined;
  rooted = undefined;
  mount(ROOT_TAG, OuterApp);
  await tick();
  await tick();
});
afterEach(() => unmount(ROOT_TAG));

describe('a ref on a ported component child, in an angular port', () => {
  it('is reported as ported, below a view and as the root', () => {
    expect([statusOf(ported, 'Outer'), statusOf(ported, 'Rooted')]).toEqual([
      'ported',
      'ported',
    ]);
  });

  it('lets the parent call the handle of a child that is the root', () => {
    rooted?.ping();

    expect(pings).toEqual([0]);
  });

  it('lets the parent call the handle of the child through its box', () => {
    outer?.ping();
    outer?.ping();

    expect(pings).toEqual([0, 1]);
  });
});
