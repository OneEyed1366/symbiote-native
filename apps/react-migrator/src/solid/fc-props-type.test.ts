import { expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';
import '../slow-compile.fixture';

const port = portSource(
  'solid-fc-props-type',
  {
    'index.tsx': `
    import React, { type FC, type FunctionComponent, type ReactNode, type VFC } from 'react';
    import { Text, View, type ViewProps } from 'react-native';

    type ArrowProps = { direction: 'prev' | 'next' };
    export const Arrow: React.FC<ArrowProps> = ({ direction }) => (
      <Text>{direction}</Text>
    );

    type BaseProps = { label: string; icon?: string };
    export const BareFc: FC<BaseProps> = ({ label }) => <Text>{label}</Text>;

    export const FnComp: FunctionComponent<BaseProps> = ({ label }) => (
      <Text>{label}</Text>
    );

    export const LegacyVfc: VFC<BaseProps> = ({ label }) => (
      <Text>{label}</Text>
    );

    export const Background: React.FC<{ children: ReactNode }> = ({ children }) => (
      <>{children}</>
    );

    export const Content: React.FC<ViewProps & { children?: ReactNode }> = ({
      children,
      ...rest
    }) => <View {...rest}>{children}</View>;

    export const Done: React.FC<Omit<BaseProps, 'icon'> & { text?: string }> = ({
      label,
      text,
    }) => (
      <View>
        <Text>{label}</Text>
        <Text>{text}</Text>
      </View>
    );

    type ToolbarProps = { title: string; children?: ReactNode };
    export const Toolbar: React.FC<ToolbarProps> & {
      Background: typeof Background;
      Content: typeof Content;
    } = ({ title, children }) => (
      <View>
        <Text>{title}</Text>
        {children}
      </View>
    );
    Toolbar.Background = Background;
    Toolbar.Content = Content;
    `,
  },
  PORT_TARGET.solid,
);

it('carries props types from FC, FunctionComponent, VFC, and intersections in Solid', () => {
  for (const name of [
    'Arrow',
    'BareFc',
    'FnComp',
    'LegacyVfc',
    'Background',
    'Content',
    'Done',
    'Toolbar',
  ]) {
    expect(statusOf(port, name)).toBe('ported');
  }
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});
