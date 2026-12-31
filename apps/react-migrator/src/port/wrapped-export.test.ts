// `export default forwardRef(Named)` exports the component declared above it, wrapper aside
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const NAMED = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  'function Plain({ name }: { name: string }) {',
  '  return <View testID={name} />;',
  '}',
];
const DEFAULTED = [...NAMED, 'export default React.forwardRef(Plain);'].join(
  '\n',
);
const ALIASED = [...NAMED, 'export const Shown = React.memo(Plain);'].join(
  '\n',
);

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

describe.each(TARGETS)(
  'a named component handed to a wrapper, in a %s port',
  target => {
    it.each([
      ['default', DEFAULTED, "export { default as Shown } from './plain';"],
      ['alias', ALIASED, "export { Shown } from './plain';"],
      [
        'list',
        [...NAMED, 'export { Plain as Shown };'].join('\n'),
        "export { Shown } from './plain';",
      ],
    ])('is exported as it is, by %s', (label, source, entry) => {
      const files = { 'index.ts': entry, 'plain.tsx': source };
      const ported = portSource(
        `wrapped-export-${label}-${target}`,
        files,
        target,
      );

      expect(ported.entries.map(each => each.status)).not.toContain('refused');
      expect(statusOf(ported, 'Plain')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);
