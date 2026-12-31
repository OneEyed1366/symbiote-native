import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const drawerSource = `
  import type { PropsWithChildren } from 'react';
  import * as React from 'react';
  import { View } from 'react-native';

  interface DrawerProps { navigation?: string }

  const LazyDrawer = (props: PropsWithChildren<DrawerProps> & {
    ref?: React.Ref<unknown>;
  }) => <View>{props.children}</View>;

  export const LegacyDrawer: React.ComponentType<DrawerProps & { ref?: React.Ref<unknown> }> = LazyDrawer;
`;

it('keeps React.Ref out of a Vue componentType so an otherwise unused type-only React import is dropped', () => {
  const ported = portSource(
    'vue-component-type-ref-prop',
    { 'index.tsx': drawerSource },
    PORT_TARGET.vueSfc,
  );
  expect(ported.entries.filter(entry => entry.status === 'refused')).toEqual(
    [],
  );
  const file = join(ported.outDir, 'index.ts');
  const code = readFileSync(file, 'utf8');
  expect(typecheckPort(ported.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  expect(code).not.toMatch(/import\s+(?:type\s+)?\*\s+as\s+React\s+from/);
});

const touchableFiles = {
  'index.ts': "export { Touchable } from './Touchable';",
  'Generic.tsx': `
    import * as React from 'react';
    import { View } from 'react-native';
    export interface IGenericProps { label?: string; children?: React.ReactNode }
    class GenericTouchable extends React.Component<IGenericProps> {
      render() { return <View>{this.props.children}</View>; }
    }
    export default GenericTouchable;
  `,
  'Touchable.tsx': `
    import type { PropsWithChildren } from 'react';
    import * as React from 'react';
    import GenericTouchable from './Generic';
    export interface ITouchableProps { label?: string }
    export const Touchable = ({ label }: PropsWithChildren<ITouchableProps> & {
      ref?: React.Ref<GenericTouchable>;
    }) => <GenericTouchable label={label} />;
  `,
};

for (const target of [PORT_TARGET.vueSfc, PORT_TARGET.vueTsx]) {
  it(`ports a React.Ref<GenericTouchable> prop type on ${target} without treating the component value as a class type`, () => {
    const ported = portSource(
      `vue-kept-ref-prop-${target}`,
      touchableFiles,
      target,
    );
    expect(ported.entries.filter(entry => entry.status === 'refused')).toEqual(
      [],
    );
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
}
