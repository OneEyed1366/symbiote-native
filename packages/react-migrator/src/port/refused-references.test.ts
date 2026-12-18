// A refused declaration takes along what only names it, or the port does not build
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const SOURCE = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  // Exported, so what is left unread once `Box` goes stays out of this check
  "export const MODE = 'dialog';",
  'export default class Box extends React.Component {',
  '  static Mode = MODE;',
  '  componentDidCatch() {}',
  '  render() {',
  '    return <View />;',
  '  }',
  '}',
  // A member tag, which a render helper has no rule for
  'const draw = () => <React.Suspense><View /></React.Suspense>;',
  'export const keep = 1;',
  'export { draw };',
].join('\n');

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
  'a refused declaration, in %s',
  target => {
    it('leaves no export and no static that names it', () => {
      const ported = portSource(
        `refused-references-${target}`,
        { 'index.tsx': SOURCE },
        target,
      );

      expect(statusOf(ported, 'Box')).toContain('componentDidCatch');
      expect(statusOf(ported, 'draw')).not.toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);
