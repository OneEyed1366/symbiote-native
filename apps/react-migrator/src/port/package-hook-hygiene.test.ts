import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET as TARGET } from './targets';

it('angular deconflicts copied runtime imports against module-scope declarations', () => {
  const files = {
    'index.ts': `
      import { useState } from 'react';
      const createState = (): number => 7;
      const computed = (): number => 8;
      export const localValues: number[] = [createState(), computed()];
      export function useCounter(): number {
        const [count] = useState<number>(1);
        return count;
      }`,
  };
  const port = portSource(
    `package-hook-hygiene/ng-collision`,
    files,
    TARGET.angular,
  );
  expect(
    typecheckPort(
      port.outDir,
      TARGET.angular,
      {},
      { platform: 'ios', entry: port.entryOut },
    ),
  ).toEqual([]);
});

it('solid types a fetch request signal against RequestInit without DOM AbortSignal clash', () => {
  const files = {
    'index.ts': `
      export async function probe(): Promise<boolean> {
        const controller = new AbortController();
        const response = await fetch('https://example.test', {
          method: 'GET',
          signal: controller.signal,
        });
        return response.ok;
      }`,
  };
  const port = portSource(
    'package-hook-hygiene/solid-fetch',
    files,
    TARGET.solid,
  );
  expect(
    typecheckPort(
      port.outDir,
      TARGET.solid,
      {},
      { platform: 'ios', entry: port.entryOut },
    ),
  ).toEqual([]);
  const code = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
  expect(code).toContain('controller.signal');
});

const hookApiFiles = {
  'types.ts': `
    export interface IModule {
      useLevel: () => number | null;
    }`,
  'index.ts': `
    import { useState } from 'react';
    import type { IModule } from './types';
    export function useLevel(): number | null {
      const [level] = useState<number | null>(null);
      return level;
    }
    export const Api: IModule = { useLevel };
    export default { useLevel, nested: { useLevel } };`,
};

it.each([
  TARGET.angular,
  TARGET.solid,
  TARGET.svelte,
  TARGET.vueSfc,
  TARGET.vueTsx,
])(
  'keeps module object keys and interface hook return types aligned on %s',
  target => {
    const port = portSource(
      `package-hook-hygiene/api-${target}`,
      hookApiFiles,
      target,
    );
    expect(
      typecheckPort(
        port.outDir,
        target,
        {},
        { platform: 'ios', entry: port.entryOut },
      ),
    ).toEqual([]);
  },
);
