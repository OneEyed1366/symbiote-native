import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

describe('svelte untyped $props optionality', () => {
  it('allows a ViewProps subtype to explicitly accept renderable children', () => {
    const port = portSource(
      'svelte-view-children-override',
      {
        'index.ts': `
        import type { ReactNode } from 'react';
        import type { ViewProps } from 'react-native';
        export interface ButtonProps extends ViewProps {
          children?: ReactNode;
        }
        export const buttonProps: ButtonProps = { children: 'label', testID: 'button' };
      `,
      },
      PORT_TARGET.svelte,
    );
    expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
  });

  it('retains upstream suppression on only the mismatched component attribute', () => {
    const port = portSource(
      'svelte-attribute-directive',
      {
        'index.tsx': `
          import { View } from 'react-native';
          function Detector({ onEvent, label }: {
            onEvent: (event: { value: unknown }) => void;
            label: string;
          }) {
            return <View testID={label} onLayout={() => onEvent({ value: 1 })}/>;
          }
          export function App({ onEvent }: { onEvent: (event: { value: number }) => void }) {
            return <Detector
              // @ts-ignore upstream native callback payload mismatch
              onEvent={onEvent}
              label={42}
            />;
          }
        `,
      },
      PORT_TARGET.svelte,
    );
    const errors = typecheckPort(port.outDir, PORT_TARGET.svelte);
    expect(errors).toEqual([
      expect.stringMatching(/App\.svelte:.*number.*string/),
    ]);
    expect(readFileSync(join(port.outDir, 'App.svelte'), 'utf8')).toContain(
      '// @ts-ignore upstream native callback payload mismatch',
    );
  });

  it('allows callers to omit non-defaulted props when the component has no carried props type', () => {
    const port = portSource(
      'svelte-untyped-props-optional',
      {
        'index.ts': "export { Consumer } from './Consumer';",
        'Child.tsx': [
          "import React from 'react';",
          "import { View, Text } from 'react-native';",
          'export function Child({ label, style, enabled = true, children, ...rest }) {',
          '  return <View style={style} {...rest}><Text>{label}</Text>{enabled ? children : null}</View>;',
          '}',
        ].join('\n'),
        'Consumer.tsx': [
          "import React from 'react';",
          "import { Child } from './Child';",
          'export function Consumer() {',
          '  return <Child />;',
          '}',
        ].join('\n'),
      },
      PORT_TARGET.svelte,
    );
    expect(statusOf(port, 'Child')).toBe('ported');
    expect(statusOf(port, 'Consumer')).toBe('ported');
    expect(typecheckPort(port.outDir, PORT_TARGET.svelte).join('\n')).toBe('');
  });

  it('accepts typed props on an untyped wrapper passed to a typed consumer', () => {
    const port = portSource(
      'svelte-untyped-rest-contravariance',
      {
        'Child.tsx': `
          import React from 'react';
          import { View } from 'react-native';
          export function Child({ label, children, ...rest }) {
            return <View {...rest}>{children}</View>;
          }
        `,
        'index.tsx': `
          import type { FC } from 'react';
          import { Child } from './Child';
          interface RowProps { label: string; children?: import('react').ReactNode }
          export const pickRow = (component: FC<RowProps>) => component;
          export const Row = pickRow(Child);
        `,
      },
      PORT_TARGET.svelte,
    );
    expect(statusOf(port, 'Child')).toBe('ported');
    expect(typecheckPort(port.outDir, PORT_TARGET.svelte).join('\n')).toBe('');
  });

  it('keeps children optional when an untyped component renders its slot', () => {
    const port = portSource(
      'svelte-untyped-children-optional',
      {
        'index.ts': "export { Consumer } from './Consumer';",
        'Child.tsx': [
          "import React from 'react';",
          "import { View, Text } from 'react-native';",
          'export function Child({ title, children }) {',
          '  return <View><Text>{title}</Text>{children}</View>;',
          '}',
        ].join('\n'),
        'Consumer.tsx': [
          "import React from 'react';",
          "import { Child } from './Child';",
          'export function Consumer() {',
          '  return <Child title="ok" />;',
          '}',
        ].join('\n'),
      },
      PORT_TARGET.svelte,
    );
    expect(statusOf(port, 'Child')).toBe('ported');
    expect(statusOf(port, 'Consumer')).toBe('ported');
    expect(typecheckPort(port.outDir, PORT_TARGET.svelte).join('\n')).toBe('');
  });
});

it('accepts a string passed to an optional ReactNode prop in Svelte', () => {
  const port = portSource(
    'svelte-string-node-prop',
    {
      'index.ts': "export { Toolbar } from './Toolbar';",
      'Done.tsx': `
        import type { ReactNode } from 'react';
        import { Text } from 'react-native';
        export function Done({ text }: { text?: ReactNode }) {
          return <Text>{text}</Text>;
        }
      `,
      'Toolbar.tsx': `
        import { Done } from './Done';
        export function Toolbar() {
          return <Done text="Close" />;
        }
      `,
    },
    PORT_TARGET.svelte,
  );
  expect(statusOf(port, 'Done')).toBe('ported');
  expect(statusOf(port, 'Toolbar')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
});

describe('svelte factory wrapper return type', () => {
  it('assigns a wrapper returning a detector call to Component<TProps & ExtraProps>', () => {
    const port = portSource(
      'svelte-factory-return-type',
      {
        'index.ts': "export { default } from './wrap';",
        'Detector.tsx': [
          "import React from 'react';",
          "import { View } from 'react-native';",
          'export function Detector({ gesture, children }: { gesture: number; children?: React.ReactNode }) {',
          '  return <View testID={String(gesture)}>{children}</View>;',
          '}',
        ].join('\n'),
        'wrap.tsx': [
          "import React from 'react';",
          "import { Detector } from './Detector';",
          'type Extra = { gestureId?: number };',
          'export default function wrap<TProps extends object>(',
          '  Component: React.ComponentType<TProps>,',
          '): React.ComponentType<TProps & Extra> {',
          '  const Wrapper = (props: TProps & Extra) => {',
          '    const { gestureId = 0 } = props;',
          '    return (',
          '      <Detector gesture={gestureId}>',
          '        <Component {...props} />',
          '      </Detector>',
          '    );',
          '  };',
          '  return Wrapper;',
          '}',
        ].join('\n'),
      },
      PORT_TARGET.svelte,
    );
    expect(statusOf(port, 'wrap')).toBe('ported');
    const code = readFileSync(join(port.outDir, 'wrap.ts'), 'utf8');
    expect(code).not.toContain('return Detector(');
    expect(typecheckPort(port.outDir, PORT_TARGET.svelte).join('\n')).toBe('');
  });
});
