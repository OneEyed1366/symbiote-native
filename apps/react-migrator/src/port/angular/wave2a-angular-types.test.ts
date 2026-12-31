import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { Component, signal } from '@angular/core';
import {
  SYMBIOTE_ELEMENTS,
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../../angular/aot-build';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('exposes local conditions used by a projected-children fallback', () => {
  const port = portSource(
    'angular-projected-fallback-local-condition',
    {
      'index.tsx': `
      import React, { Children, type ReactNode } from 'react';
      import { View, Text } from 'react-native';
      export function Callout({ children }: { children?: ReactNode }) {
        const hasChildren = () => Children.count(children) > 0;
        return <View>{hasChildren() ? <View>{children}</View> : <Text>Empty</Text>}</View>;
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Callout')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
  const output = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
  expect(output).toMatch(/@if \(scope\.\w+\(\)\)/);
  buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
});
it('keeps React element type guards assignable to Angular child values', () => {
  const port = portSource(
    'angular-child-element-predicate',
    {
      'index.tsx': `
      import React, { type ReactNode } from 'react';
      import { View } from 'react-native';
      const isView = (child: ReactNode): child is React.ReactElement<typeof View> =>
        React.isValidElement(child) && child.type === View;
      export function Frame({ children }: { children?: ReactNode }) {
        return <View testID={isView(children) ? 'yes' : 'no'} />;
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Frame')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});
it('lowers a factory assigned under a platform condition', () => {
  const port = portSource(
    'angular-conditional-factory-assignment',
    {
      'factory.tsx': `
        import React, { forwardRef } from 'react';
        export default function createWrapper(ViewComponent: React.ComponentType<{ testID?: string }>, commands: { ping(): void }) {
          return forwardRef<unknown, { testID?: string }>((props, ref) => { commands.ping(); return <ViewComponent {...props} />; });
        }
      `,
      'index.tsx': `
        import React from 'react';
        import { Platform, View } from 'react-native';
        import createWrapper from './factory';
        const commands = { ping() {} };
        let Alternate: any = null;
        if (Platform.OS === 'ios') Alternate = createWrapper(View, commands);
        export function Frame() { return <View testID={Alternate ? 'yes' : 'no'} />; }
      `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Frame')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
  buildAngularPort(
    port.outDir,
    ['index.ts', 'factory.ts'],
    `${port.outDir}-aot`,
  );
});
it('reads the type of an optional child in Children.forEach', () => {
  const port = portSource(
    'angular-foreach-child-type',
    {
      'index.tsx': `
        import React from 'react';
        import { View } from 'react-native';
        export class Layer extends React.PureComponent<{ children?: React.ReactElement[] }> {
          render() {
            let found = false;
            React.Children.forEach(this.props.children, child => {
              if (child?.type === View) found = true;
            });
            return <View testID={found ? 'found' : 'missing'} />;
          }
        }
      `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Layer')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});
it('preserves indexed prop types read from a component prototype', () => {
  const port = portSource(
    'angular-prototype-prop-type',
    {
      'index.tsx': `
        import React from 'react';
        import { View } from 'react-native';
        export class ShapeSource extends React.Component<{ shape?: string }> {
          render() { return <View testID={this.props.shape} />; }
        }
        export type Shape = (typeof ShapeSource.prototype.props)['shape'];
      `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'ShapeSource')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});
it('keeps prototype-assigned component members available to decorators', async () => {
  const port = portSource(
    'angular-prototype-members',
    {
      'index.tsx': `
      import React from 'react';
      import { View } from 'react-native';
      export function HostView({ testID }: { testID?: string }) { return <View testID={testID} />; }
      export class Callout extends React.Component<{}> {
        context!: string;
        getNativeComponent!: () => typeof HostView;
        getCommand!: (name: string) => string;
        render() { const Target = this.getNativeComponent(); return <Target testID="prototype-view" />; }
      }
      function decorate<T extends typeof Callout>(Component: T): T {
        Component.prototype.getNativeComponent = function () { return HostView; };
        Component.prototype.getCommand = function (name) { return this.context + name; };
        return Component;
      }
      export default decorate(Callout);
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Callout')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
  const aot = `${port.outDir}-aot`;
  buildAngularPort(port.outDir, ['index.ts'], aot);
  const { Callout } = await import(/* @vite-ignore */ `${aot}/index.js`);
  @Component({
    selector: 'prototype-host',
    standalone: true,
    imports: [Callout],
    template: '<Callout></Callout>',
  })
  class Host {}
  registerComposedComponent('prototype-host');
  const live = createLiveTree(installRecordingFabric());
  const root = 91_698;
  mount(root, Host);
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(
      live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'prototype-view',
      ),
    ).toHaveLength(1);
  } finally {
    unmount(root);
  }
});
it('preserves children types and children passed to components in a mapped list', async () => {
  const port = portSource(
    'angular-mapped-children',
    {
      'index.tsx': `
      import React from 'react';
      import { View, type ViewProps } from 'react-native';
      export type MarkerProps = ViewProps & { label?: string };
      export function Marker(props: MarkerProps) { return <View {...props} />; }
      type Child = MarkerProps['children'];
      export function Frame({ child, items }: { child?: Child; items: number[] }) {
        return <>{items.map(item => { return <Marker key={item}>{child}</Marker>; })}</>;
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Frame')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
  const output = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
  expect(output).toMatch(/children:\s*child\(\)/);
  const aot = `${port.outDir}-aot`;
  buildAngularPort(port.outDir, ['index.ts'], aot);
  const { Frame } = await import(/* @vite-ignore */ `${aot}/index.js`);
  const items = signal([1, 2]);
  @Component({
    selector: 'mapped-child-host',
    standalone: true,
    imports: [Frame, SYMBIOTE_ELEMENTS],
    template:
      '<ng-template #child><view testID="projected-marker" /></ng-template><Frame [child]="child" [items]="items()"></Frame>',
  })
  class Host {
    readonly items = items;
  }
  registerComposedComponent('mapped-child-host');
  const live = createLiveTree(installRecordingFabric());
  const root = 91_699;
  mount(root, Host);
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    const projected = () =>
      live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'projected-marker',
      );
    expect(projected()).toHaveLength(2);
    items.set([2]);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(projected()).toHaveLength(1);
    items.set([]);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(projected()).toHaveLength(0);
  } finally {
    unmount(root);
  }
});
it('retains the event type when a dynamic component forwards a handler', () => {
  const port = portSource(
    'angular-dynamic-event',
    {
      'index.tsx': `
      import React from 'react';
      import { View, type GestureResponderEvent } from 'react-native';
      export function Frame({ onPress }: { onPress?: (event: GestureResponderEvent) => void }) {
        const Target = View;
        return <Target onTouchEnd={event => { event.stopPropagation(); onPress?.(event); }} />;
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Frame')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});
it('preserves React Component types alongside the Angular decorator', () => {
  const port = portSource(
    'angular-react-component-type',
    {
      'index.tsx': `
      import React, { Component } from 'react';
      import { View } from 'react-native';
      type Props = { label: string };
      export type Instance = Component<Props>;
      export class Widget extends React.Component<Props> {
        render() { return <View testID={this.props.label} />; }
      }
    `,
    },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'Widget')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.angular)).toEqual([]);
});
