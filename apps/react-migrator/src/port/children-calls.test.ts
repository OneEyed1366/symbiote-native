import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const source = [
  "import React, { Children as Kids } from 'react';",
  "import type { ReactElement, ReactNode } from 'react';",
  "import { View } from 'react-native';",
  'export const wrap = (children: ReactNode) => Kids.map(children, child => {',
  '  if (child == null) return null;',
  '  const element = child as ReactElement<any>;',
  '  return <View>{React.cloneElement(element, { style: [element.props.style] })}</View>;',
  '});',
  'export const readElsewhere = (value: unknown) => value as React.ReactElement<any>;',
].join('\n');

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'uses the normalized child props in a %s port',
  target => {
    const port = portSource(
      `loose-child-cast-${target}`,
      { 'index.tsx': source },
      target,
    );
    const code = readFileSync(join(port.outDir, 'index.ts'), 'utf8');

    expect(typecheckPort(port.outDir, target)).toEqual([]);
    expect(code).toContain('const element = child;');
    expect(code).toContain('value as VNode');
  },
);
