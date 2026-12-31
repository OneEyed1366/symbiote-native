// A hook called as `React.useX()` is the same hook as a named import of it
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

const WARNS_ON_MOUNT = [
  'export function Warn({ name }: { name: string }): null {',
  '  React.useEffect(() => {',
  '    console.warn(name);',
  '  }, []);',
  '  return null;',
  '}',
];

const IMPORTS = [
  ['a default import', "import React from 'react';"],
  ['a namespace import', "import * as React from 'react';"],
];

describe.each(IMPORTS)(
  'a headless component calling React.useEffect through %s',
  (_title, line) => {
    it.each(TARGETS)('is ported to %s and passes tsc', target => {
      const source = [line, ...WARNS_ON_MOUNT].join('\n');
      const ported = portSource(
        `namespace-hooks-${target}`,
        { 'index.ts': source },
        target,
      );

      expect(statusOf(ported, 'Warn')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);
