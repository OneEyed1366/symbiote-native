// A value of `react` no rule ported would reach the output as a name nothing imports
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

// The call stands in an effect, which every printer keeps whatever it draws
const box = (imports: string, call: string) => ({
  'index.tsx': [
    imports,
    'export const Box = ({ label }: { label: string }) => {',
    '  useEffect(() => {',
    `    ${call};`,
    '  }, [label]);',
    '  return null;',
    '};',
  ].join('\n'),
});

const BY_NAMESPACE = box(
  "import * as React from 'react';\nimport { useEffect } from 'react';",
  'React.startTransition(() => undefined)',
);
const BY_NAME = box(
  "import { useEffect, startTransition } from 'react';",
  'startTransition(() => undefined)',
);

describe.each([
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
])('a React value with no rule, in a %s port', target => {
  it.each([
    ['a namespace', BY_NAMESPACE],
    ['its own name', BY_NAME],
  ])('refuses the component that reads it through %s', (shape, source) => {
    const ported = portSource(
      `leftover-react/${target}/${shape}`,
      source,
      target,
    );

    expect(statusOf(ported, 'Box')).toMatch(/^React API \w+ has no rule/);
  });
});
