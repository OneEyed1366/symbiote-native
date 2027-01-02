// As an SVG renderer picks its root tag from a table, after it bailed out on no data
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const FILES = {
  'parts.tsx': [
    "import type { ReactNode } from 'react';",
    "import { View } from 'react-native';",
    'export function Box({ children }: { children?: ReactNode }) {',
    '  return <View>{children}</View>;',
    '}',
    'export const parts = { box: Box };',
  ].join('\n'),
  'index.tsx': [
    "import { parts } from './parts';",
    'export function Frame({ label }: { label: string | null }) {',
    '  if (!label) {',
    '    return null;',
    '  }',
    '  const Root = parts.box;',
    '  return <Root />;',
    '}',
  ].join('\n'),
};

// A class with state stays a class, and is a tag all the same
const KEPT_CLASS = {
  ...FILES,
  'parts.tsx': [
    "import { Component } from 'react';",
    "import { View } from 'react-native';",
    'export class Box extends Component<{ testID?: string }, { count: number }> {',
    '  state = { count: 0 };',
    '  render() {',
    '    return <View testID={this.props.testID} />;',
    '  }',
    '}',
    'export const parts = { box: Box };',
  ].join('\n'),
};

describe.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'a tag read from a module table after an early return, in %s',
  target => {
    it('stays a plain value', () => {
      const ported = portSource(`tag-behind-guard/${target}`, FILES, target);

      expect(statusOf(ported, 'Frame')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });

    it('may be a kept class', () => {
      const ported = portSource(
        `tag-behind-guard-class/${target}`,
        KEPT_CLASS,
        target,
      );

      expect(statusOf(ported, 'Frame')).toBe('ported');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    });
  },
);
