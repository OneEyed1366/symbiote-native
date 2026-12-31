import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { PORT_TARGET } from './port-package';
import { portSource } from './rules-harness';

const files = {
  'Root.ts': `import React from 'react';
    export default React.createContext(false);`,
  'index.tsx': `import { use } from 'react';
    import { View } from 'react-native';
    import Inside from './Root';
    export function useInside() { const inside = use(Inside); return inside; }
    export function Panel({ children }: { children?: React.ReactNode }) {
      return <Inside value><View>{children}</View></Inside>;
    }`,
};

it.each(Object.values(PORT_TARGET))(
  'keeps the default context and its reader on %s',
  target => {
    const { outDir, entries } = portSource(
      `default-context-${target}`,
      files,
      target,
    );
    expect(entries.filter(entry => entry.status === 'refused')).toEqual([]);
    const context = readFileSync(join(outDir, 'Root.ts'), 'utf8');
    if (target === PORT_TARGET.react) {
      expect(context).toContain('export default React.createContext(false)');
      return;
    }
    expect(context).toMatch(/export default createContextBridge\(.*false\)/);
    if (target === PORT_TARGET.vueSfc) {
      expect(readFileSync(join(outDir, 'Panel.vue'), 'utf8')).toContain(
        'Inside.provide(',
      );
      expect(readFileSync(join(outDir, 'index.ts'), 'utf8')).toContain(
        'Inside.read()',
      );
    }
  },
);
