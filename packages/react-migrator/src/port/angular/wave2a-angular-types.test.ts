import { expect, it } from 'vitest';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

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
