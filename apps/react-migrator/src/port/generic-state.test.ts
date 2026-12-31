// Solid's setter takes no value of a type parameter, which React's takes as any other
import { readFileSync } from 'node:fs';
import '../slow-compile.fixture';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const hook = (type: string, declared: string): string =>
  [
    "import { useState } from 'react';",
    `export function useLast${declared}(read: () => Promise<${type}>) {`,
    `  const [last, setLast] = useState<${type} | null>(null);`,
    '  const load = () => read().then(value => setLast(value));',
    '  return { last, load };',
    '}',
  ].join('\n');

const GENERIC = { 'index.ts': hook('TValue', '<TValue extends object>') };

describe('a state typed by a type parameter', () => {
  it.each(Object.values(PORT_TARGET))(
    'takes a value in the %s port, which type-checks',
    target => {
      const port = portSource(`generic-state-${target}`, GENERIC, target);

      expect(typecheckPort(port.outDir, target)).toEqual([]);
    },
  );

  // Read off the copied helper: a memo of node's `solid-js` build never reruns
  it("takes a value or an updater in the solid port, as React's setter", async () => {
    const port = portSource('generic-value', GENERIC, PORT_TARGET.solid);
    const copied: {
      createState: (
        initial: number,
      ) => [
        () => number,
        (next: number | ((previous: number) => number)) => void,
      ];
    } = await import(/* @vite-ignore */ join(port.outDir, 'create-state.ts'));
    const [read, set] = copied.createState(1);

    set(5);
    expect(read()).toBe(5);
    set(previous => previous + 1);

    expect(read()).toBe(6);
  });

  it('stays a plain signal in the solid port when its type is concrete', () => {
    const files = { 'index.ts': hook('string', '') };

    const port = portSource('concrete-state', files, PORT_TARGET.solid);

    expect(readFileSync(join(port.outDir, 'index.ts'), 'utf8')).toContain(
      'createSignal<string | null>',
    );
  });
});
