// As the barrel of `react-native-svg`: types imported unmarked and handed on by `export type`
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const SOURCE = {
  'shapes.ts': [
    'export type Point = { x: number };',
    'export const origin: Point = { x: 0 };',
  ].join('\n'),
  // As its `fabric/utils.ts`: a type nothing else reads, listed after its declaration
  'sizes.ts': ['type Size = { width: number };', 'export type { Size };'].join(
    '\n',
  ),
  'index.ts': [
    "import { Point, origin } from './shapes';",
    'export { origin };',
    'export type { Point };',
    "export type { Size } from './sizes';",
  ].join('\n'),
};

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.solid])(
  'a re-exported type in a %s port',
  target => {
    it('is imported as a type, and the port passes tsc', () => {
      const ported = portSource(`type-reexport-${target}`, SOURCE, target);

      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);
