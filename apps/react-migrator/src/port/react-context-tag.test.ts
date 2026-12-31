import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { PORT_TARGET } from './port-package';
import { portSource } from './rules-harness';

it('uses the context itself only for providers created by React', () => {
  const source = `import * as React from 'react';
    const Mode = React.createContext(0);
    export function Panel({ Other }) {
      return <Mode.Provider value={1}><Other.Provider /></Mode.Provider>;
    }`;
  const { outDir } = portSource(
    'react-context-tag',
    { 'index.tsx': source },
    PORT_TARGET.react,
  );
  const output = readFileSync(join(outDir, 'index.tsx'), 'utf8');
  expect(output).toContain('<Mode value={1}><Other.Provider /></Mode>');
});
