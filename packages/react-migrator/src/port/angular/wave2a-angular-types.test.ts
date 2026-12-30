import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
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
