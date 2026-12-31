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

const RETURNED_MEMO = [
  "import { useMemo } from 'react';",
  'export interface Detector {',
  '  detect(image: string | number): string[];',
  '}',
  'declare function createDetector(mode?: string): Detector;',
  'export function useDetector(mode?: string): Detector {',
  '  return useMemo(() => {',
  '    const inner = createDetector(mode);',
  '    return {',
  '      ...inner,',
  '      detect(image) {',
  '        return inner.detect(image);',
  '      },',
  '    };',
  '  }, [mode]);',
  '}',
].join('\n');

describe.each(TARGETS)(
  'hook returning useMemo preserves contextual parameter types in %s',
  target => {
    it('keeps contextual parameter type on returned object method', () => {
      const ported = portSource(
        `hook-returned-memo-${target}`,
        { 'index.ts': RETURNED_MEMO },
        target,
      );

      expect(statusOf(ported, 'useDetector')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);
