import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

it('keeps a generic forwarded ref in Svelte wrapper properties', () => {
  const target = PORT_TARGET.svelte;
  const ported = portSource(
    'svelte-generic-wrapper-ref',
    {
      'index.ts': `
        import type React from 'react';
        export type WrapperSpecificProperties<T = unknown> = {
          ref?: React.Ref<T> | undefined;
          onGestureUpdate?: () => void;
        };
        export type NativeWrapperProperties<T = unknown> =
          WrapperSpecificProperties<T> & { enabled?: boolean };
        export function readRef<T>(props: NativeWrapperProperties<T>) {
          return props.ref;
        }
      `,
    },
    target,
  );

  const output = readFileSync(join(ported.outDir, ported.entryOut), 'utf8');
  expect(output).toContain('ref?:');
  expect(typecheckPort(ported.outDir, target)).toEqual([]);
});
