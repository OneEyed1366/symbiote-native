import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

it.each([PORT_TARGET.solid, PORT_TARGET.svelte])(
  'accepts object props in a generic wrapper without losing required fields in %s',
  target => {
    const port = portSource(
      `generic-component-props/${target}`,
      {
        'index.tsx': `
          import React from 'react';
          export default function wrap<P>(Child: React.ComponentType<P>) {
            return (props: P & { enabled?: boolean }) => <Child {...props} />;
          }
        `,
      },
      target,
    );
    expect(statusOf(port, 'wrap')).toBe('ported');
    const framework = target === PORT_TARGET.solid ? 'solid-js' : 'svelte';
    writeFileSync(
      join(port.outDir, 'consumer.ts'),
      `import wrap from './index';
       import type { Component, ComponentProps } from '${framework}';
       declare const Child: Component<{ label: string }>;
       const Wrapped = wrap(Child);
       type Props = ComponentProps<typeof Wrapped>;
       export const valid: Props = { label: 'ok', enabled: true };
       // @ts-expect-error The child still requires its label
       export const invalid: Props = { enabled: true };`,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
