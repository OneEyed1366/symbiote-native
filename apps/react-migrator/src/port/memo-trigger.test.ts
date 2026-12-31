// A memo's deps list is what makes it recompute, so a port has to read each dep the body does not
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';
import type { IPortTarget } from './port-package';

const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
];

// `version` is only a trigger, the body never names it
const TRIGGER_ONLY = [
  "import { useMemo, useState } from 'react';",
  'export function useVersioned(read: () => number): { values: number[]; bump(): void } {',
  '  const [version, setVersion] = useState(0);',
  '  const values = useMemo(() => [read()], [version]);',
  '  return { values, bump: () => setVersion(version + 1) };',
  '}',
].join('\n');

const NAMED_IN_BODY = [
  "import { useMemo, useState } from 'react';",
  'export function useDoubled(): { doubled: number; bump(): void } {',
  '  const [count, setCount] = useState(0);',
  '  const doubled = useMemo(() => count * 2, [count]);',
  '  return { doubled, bump: () => setCount(count + 1) };',
  '}',
].join('\n');

// The memo as the port wrote it, up to the `return` that follows it
function memoOf(code: string, name: string): string {
  const start = code.indexOf(`const ${name} =`);
  return code.slice(start, code.indexOf('\n  return', start));
}

function portedMemo(
  source: string,
  hook: string,
  memo: string,
  target: IPortTarget,
): string {
  const ported = portSource(
    `memo-deps-${hook}-${target}`,
    { 'index.ts': source },
    target,
  );
  return memoOf(
    readFileSync(join(ported.outDir, ported.entryOut), 'utf8'),
    memo,
  );
}

describe('a memo whose deps list holds a value its body does not read', () => {
  it.each(TARGETS)('reads that value inside the memo on %s', target => {
    const memo = portedMemo(TRIGGER_ONLY, 'useVersioned', 'values', target);

    expect(memo).toMatch(/\bversion\b/);
  });
});

describe('a memo whose body reads every dep already', () => {
  it.each(TARGETS)('gets no second read of it on %s', target => {
    const memo = portedMemo(NAMED_IN_BODY, 'useDoubled', 'doubled', target);

    expect(memo.match(/\bcount\b/g)).toHaveLength(1);
  });
});
