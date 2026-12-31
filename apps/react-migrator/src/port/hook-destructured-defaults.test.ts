import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
];

const DEFAULTED_OPTION = [
  "import { useMemo, useRef } from 'react';",
  'export interface ScannerOptions {',
  '  formats: string[];',
  "  resolution?: 'preview' | 'full';",
  '  onScanned: (codes: string[]) => void;',
  '}',
  'export function useScanner({',
  '  formats,',
  "  resolution = 'preview',",
  '  onScanned,',
  '}: ScannerOptions): { formats: string[]; resolution: string; fire: () => void } {',
  '  const stable = useRef(onScanned);',
  '  stable.current = onScanned;',
  '  return useMemo(',
  '    () => ({',
  '      formats,',
  '      resolution,',
  '      fire: () => stable.current(formats),',
  '    }),',
  '    [formats, resolution],',
  '  );',
  '}',
].join('\n');

const DEFAULTED_WITH_REST = [
  "import { useMemo, useRef } from 'react';",
  'export interface DetectorOptions {',
  '  mode?: string;',
  "  resolution?: 'preview' | 'full';",
  '  onDetected: (items: string[]) => void;',
  '}',
  'export function useDetector({',
  '  onDetected,',
  "  resolution = 'preview',",
  '  ...options',
  '}: DetectorOptions): { key: string; fire: () => void } {',
  '  const stable = useRef(onDetected);',
  '  stable.current = onDetected;',
  '  const optionsKey = JSON.stringify({ ...options, resolution });',
  '  return useMemo(',
  '    () => ({',
  '      key: optionsKey,',
  '      fire: () => stable.current([]),',
  '    }),',
  '    [optionsKey],',
  '  );',
  '}',
].join('\n');

const CALLER_DEFAULTED = [
  "import { useScanner } from './hook';",
  'export function read(formats: string[]) {',
  '  return useScanner({ formats, onScanned: () => {} });',
  '}',
].join('\n');

const CALLER_REST = [
  "import { useDetector } from './hook';",
  'export function read(mode: string) {',
  '  return useDetector({ mode, onDetected: () => {} });',
  '}',
].join('\n');

describe.each(TARGETS)(
  'destructured hook parameters with defaults in %s',
  target => {
    it('ports a defaulted destructured option and passes tsc', () => {
      const ported = portSource(
        `hook-defaulted-option-${target}`,
        { 'index.ts': CALLER_DEFAULTED, 'hook.ts': DEFAULTED_OPTION },
        target,
      );

      expect(statusOf(ported, 'useScanner')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('ports a defaulted destructured option with rest and passes tsc', () => {
      const ported = portSource(
        `hook-defaulted-rest-${target}`,
        { 'index.ts': CALLER_REST, 'hook.ts': DEFAULTED_WITH_REST },
        target,
      );

      expect(statusOf(ported, 'useDetector')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);
