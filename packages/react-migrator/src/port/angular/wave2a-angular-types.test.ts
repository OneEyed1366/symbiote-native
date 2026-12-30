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
