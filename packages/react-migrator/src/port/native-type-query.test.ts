import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

it.each(Object.values(PORT_TARGET))(
  'accepts the adapter host in a type-only native function query on %s',
  target => {
    const port = portSource(
      `native-query-${target}`,
      {
        'index.ts': `
      import type { findNodeHandle as resolve } from 'react-native';
      export type Target = Parameters<typeof resolve>[0];
    `,
      },
      target,
    );
    writeFileSync(
      join(port.outDir, 'consumer.ts'),
      `
    import type { Target } from './index';
    import type { IHostInstance } from '@symbiote-native/engine';
    declare const node: IHostInstance;
    export const holder: Target = node;
  `,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
