// As an SVG parser types what it builds from data as `JSX.Element | string`
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const FILES = {
  'index.tsx': [
    "import type { JSX } from 'react';",
    "import { View } from 'react-native';",
    'export function boxFor(name: string, index: number): JSX.Element | string {',
    "  return name === '' ? name : <View key={index} testID={name} />;",
    '}',
    'export function first(boxes: JSX.Element[]): JSX.Element | null {',
    '  return boxes[0] ?? null;',
    '}',
  ].join('\n'),
};

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx, PORT_TARGET.solid])(
  '`JSX.Element` of react, in %s',
  target => {
    it('is the element type of the target', () => {
      const ported = portSource(`jsx-element-type/${target}`, FILES, target);

      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);
