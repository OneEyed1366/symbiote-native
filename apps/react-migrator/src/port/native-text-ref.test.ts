import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

it.each(Object.values(PORT_TARGET))(
  'resolves a ComponentRef to an aliased native Text on %s',
  target => {
    const port = portSource(
      `native-text-query-${target}`,
      {
        'index.ts': `
      import type { ComponentRef } from 'react';
      import { Text as Label } from 'react-native';
      import type { IHostInstance } from '@symbiote-native/engine';
      export function read(node: ComponentRef<typeof Label>): IHostInstance { return node; }
      export function shadow(Label: (props: { ref?: React.Ref<number> }) => null, node: ComponentRef<typeof Label>): number { return node; }`,
      },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
