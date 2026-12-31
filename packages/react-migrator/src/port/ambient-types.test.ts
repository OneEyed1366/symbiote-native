import '../slow-compile.fixture';
// Ambient `.d.ts` files are imported by nothing, and a port type-checks only with them beside it
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const DECLARATION = [
  "declare module 'untyped-thing/deep' {",
  '  export function read(): string;',
  '}',
].join('\n');

const GLOBAL_DECLARATION = [
  'export {};',
  '',
  'declare global {',
  '  var _setGestureStateSync: ((handlerTag: number, state: number) => void) | undefined;',
  '}',
].join('\n');

const FILES = {
  'index.ts': 'export const one = 1;',
  'ts-declarations/thing.d.ts': DECLARATION,
  'global.d.ts': 'type ILeftBehind = string;',
};

const GLOBAL_FILES = {
  'index.ts': [
    'export function setState(tag: number, state: number): void {',
    '  globalThis._setGestureStateSync?.(tag, state);',
    '}',
  ].join('\n'),
  'global.d.ts': GLOBAL_DECLARATION,
};

describe('the ambient declarations of a package', () => {
  it.each(Object.values(PORT_TARGET))(
    'go into the %s port where they were, as they were',
    target => {
      const { outDir } = portSource(`ambient-${target}`, FILES, target);

      const copy = join(outDir, 'ts-declarations/thing.d.ts');
      expect(readFileSync(copy, 'utf8')).toBe(DECLARATION);
    },
  );

  it.each(Object.values(PORT_TARGET))(
    'copies a `declare global` file into the %s port so `globalThis` typechecks',
    target => {
      const { outDir } = portSource(
        `ambient-global-${target}`,
        GLOBAL_FILES,
        target,
      );

      const copy = join(outDir, 'global.d.ts');
      expect(readFileSync(copy, 'utf8')).toBe(GLOBAL_DECLARATION);
      expect(typecheckPort(outDir, target)).toEqual([]);
    },
  );

  it('leave behind a `.d.ts` that declares no module', () => {
    const { outDir } = portSource('ambient-plain', FILES);

    expect(existsSync(join(outDir, 'global.d.ts'))).toBe(false);
  });
});
