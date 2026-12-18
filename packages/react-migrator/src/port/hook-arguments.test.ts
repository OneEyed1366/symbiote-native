// A hook is called once, up front, so a plain value it is handed is made up front too
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const PLAIN_LOCAL = [
  "import { useState } from 'react';",
  "import { Platform } from 'react-native';",
  'function useFlag(isWeb: boolean): [boolean] {',
  '  const [flag] = useState(isWeb);',
  '  return [flag];',
  '}',
  'export function useWebFlag(extra: boolean): [boolean] {',
  "  const isWeb = Platform.OS === 'web' && extra;",
  '  return useFlag(isWeb);',
  '}',
].join('\n');

// What the first hook hands back changes, so the second takes it as a value read over time
const READ_LOCAL = [
  "import { useState } from 'react';",
  'function useCount(): [number] {',
  '  const [count] = useState(0);',
  '  return [count];',
  '}',
  'function useDouble(value: number): [number] {',
  '  const [doubled] = useState(value * 2);',
  '  return [doubled];',
  '}',
  'export function useBoth(): [number] {',
  '  const [count] = useCount();',
  '  const twice = count + 1;',
  '  return useDouble(twice);',
  '}',
  'export function useFixed(): [number] {',
  '  return useDouble(4);',
  '}',
].join('\n');

// A hook's own result goes on to the next hook as it is, and the hook that made it still runs once
const HOOK_VALUE = [
  "import { useState } from 'react';",
  'function useLoaded(start: number): number | null {',
  '  const [loaded] = useState<number | null>(start);',
  '  return loaded;',
  '}',
  'function useSeen(request: number | null): [string] {',
  "  const [seen] = useState('');",
  '  return [`${seen}${request}`];',
  '}',
  'export function useBoth(start: number): [string] {',
  '  const request = useLoaded(start);',
  "  const [mark] = useState('!');",
  '  const [seen] = useSeen(request);',
  '  return [`${seen}${request}${mark}`];',
  '}',
].join('\n');

// A memo's value goes on as it is, a copy of its body in the getter would be a second memo
const MEMO_VALUE = [
  "import { useMemo, useState } from 'react';",
  'function useSeen(size: number): [string] {',
  "  const [seen] = useState('');",
  '  return [`${seen}${size}`];',
  '}',
  'export function useBoth(start: number): [string] {',
  '  const [mark] = useState(0);',
  '  const size = useMemo(() => start * 2 + 1, [start]);',
  '  const [seen] = useSeen(size);',
  '  return [`${seen}${size}${mark}`];',
  '}',
].join('\n');

// The callee checks the value for null, then reads it again, as React's const parameter allows
const NARROWED_PARAM = [
  "import { useCallback, useState } from 'react';",
  'type IBox = { size: number };',
  'function useBox(): [IBox | null] {',
  '  const [box] = useState<IBox | null>(null);',
  '  return [box];',
  '}',
  'function useSize(box: IBox | null): [() => number] {',
  '  const size = useCallback(() => {',
  "    if (!box) throw new Error('no box');",
  '    return box.size;',
  '  }, [box]);',
  '  return [size];',
  '}',
  'export function useBoxSize(): [() => number] {',
  '  const [box] = useBox();',
  '  return useSize(box);',
  '}',
].join('\n');

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
];

describe.each(TARGETS)(
  'a hook argument made in the hook body, in a %s port',
  target => {
    it('is made before the hook that takes it, when nothing reactive goes into it', () => {
      const ported = portSource(
        `hook-arguments/plain/${target}`,
        { 'index.ts': PLAIN_LOCAL },
        target,
      );
      const code = readFileSync(join(ported.outDir, ported.entryOut), 'utf8');

      expect(statusOf(ported, 'useWebFlag')).toBe('ported');
      // Angular spells the hook `injectFlag`
      expect(code.indexOf('const isWeb')).toBeLessThan(
        code.indexOf('Flag(isWeb)'),
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('is the result of a hook that still runs once when it is the argument itself', () => {
      const ported = portSource(
        `hook-arguments/hook-value/${target}`,
        { 'index.ts': HOOK_VALUE },
        target,
      );
      const code = readFileSync(join(ported.outDir, ported.entryOut), 'utf8');

      expect(statusOf(ported, 'useBoth')).toBe('ported');
      expect(code.match(/[Ll]oaded\(start\)/g)).toHaveLength(1);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('is not copied into the getter when a memo made it', () => {
      const ported = portSource(
        `hook-arguments/memo-value/${target}`,
        { 'index.ts': MEMO_VALUE },
        target,
      );
      const code = readFileSync(join(ported.outDir, ported.entryOut), 'utf8');

      expect(statusOf(ported, 'useBoth')).toBe('ported');
      expect(code.match(/start \* 2 \+ 1/g)).toHaveLength(1);
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('is handed over as a value read over time when another hook made it', () => {
      const ported = portSource(
        `hook-arguments/read/${target}`,
        { 'index.ts': READ_LOCAL },
        target,
      );

      expect(statusOf(ported, 'useBoth')).toBe('ported');
      expect(statusOf(ported, 'useFixed')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('keeps what the callee checked on a parameter it reads over time', () => {
      const ported = portSource(
        `hook-arguments/narrowed/${target}`,
        { 'index.ts': NARROWED_PARAM },
        target,
      );

      expect(statusOf(ported, 'useBoxSize')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);
