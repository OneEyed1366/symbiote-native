// What the oracle runs for one folder: our hand tests and the scenarios written beside them
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { testSources } from './test-sources';

const BASE = fileURLToPath(
  new URL('../../.ports/rules/test-sources', import.meta.url),
);
const HAND = join(BASE, 'hand');
const SCENARIOS = join(BASE, 'scenarios');

const write = (root: string, file: string): void => {
  mkdirSync(join(root, file, '..'), { recursive: true });
  writeFileSync(join(root, file), '');
};

beforeAll(() => {
  write(HAND, 'react/use-thing.test.tsx');
  write(HAND, 'react/use-thing.tsx');
  write(SCENARIOS, 'react/use-thing.scenario.tsx');
  write(SCENARIOS, 'react/notes.md');
});

afterAll(() => rmSync(BASE, { recursive: true, force: true }));

const ROOTS = { handRoot: HAND, scenarioRoot: SCENARIOS };

describe('the tests of one oracle folder', () => {
  it('lists a scenario beside the hand test of one name, under a name vitest runs', () => {
    expect(testSources(ROOTS, 'react')).toEqual([
      {
        file: 'react/use-thing.test.tsx',
        path: join(HAND, 'react/use-thing.test.tsx'),
      },
      {
        file: 'react/use-thing.scenario.test.tsx',
        path: join(SCENARIOS, 'react/use-thing.scenario.tsx'),
      },
    ]);
  });

  it('reads the scenarios from another folder than the hand tests when told to', () => {
    write(HAND, 'next/use-other.test.ts');
    write(SCENARIOS, 'common/use-other.scenario.ts');

    expect(testSources(ROOTS, 'next', 'common')).toEqual([
      {
        file: 'next/use-other.test.ts',
        path: join(HAND, 'next/use-other.test.ts'),
      },
      {
        file: 'common/use-other.scenario.test.ts',
        path: join(SCENARIOS, 'common/use-other.scenario.ts'),
      },
    ]);
  });

  it('is empty for a folder that neither root holds', () => {
    expect(testSources(ROOTS, 'core')).toEqual([]);
  });
});
