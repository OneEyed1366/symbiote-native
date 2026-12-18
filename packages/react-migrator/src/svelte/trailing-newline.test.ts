import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

it('ends every generated Svelte component with one newline', () => {
  const ported = portSource(
    'svelte-trailing-newline',
    {
      'index.tsx': `
        import { useEffect } from 'react';
        import { View } from 'react-native';
        export function Watch({ onStart }: { onStart: () => void }) {
          useEffect(() => onStart(), [onStart]);
          return null;
        }
        export function Visible() {
          return <View testID="visible" />;
        }
      `,
    },
    PORT_TARGET.svelte,
  );

  for (const name of ['Watch.svelte', 'Visible.svelte']) {
    const code = readFileSync(join(ported.outDir, name), 'utf8');
    expect(code.endsWith('\n')).toBe(true);
    expect(code.endsWith('\n\n')).toBe(false);
  }
});
