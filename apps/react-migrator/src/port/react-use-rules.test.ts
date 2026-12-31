import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const files = {
  'Responder.ts': `import React from 'react';
    export const Responder = React.createContext(false);
    export const PendingContext = Promise.resolve(false);`,
  'index.ts': `import React, { createContext, use as read } from 'react';
    import { Responder as Active } from './Responder';
    export const Detector = createContext('outside');
    export function useDetector() { return read(Detector); }
    export function useResponder() { const active = React.use(Active); return active; }`,
};

it.each(Object.values(PORT_TARGET))(
  'reads local and imported contexts on %s',
  target => {
    const { entries, outDir } = portSource(
      `react-use-${target}`,
      files,
      target,
    );
    expect(entries.filter(entry => entry.status === 'refused')).toEqual([]);
    if (target === PORT_TARGET.vueSfc) {
      const output = readFileSync(join(outDir, 'index.ts'), 'utf8');
      expect(output).toContain('Detector.read()');
      expect(output).toContain('Active.read()');
    }
  },
);

it('does not hoist conditional reads of a default context', () => {
  const result = portSource('react-use-default-refused', {
    'Root.ts': `import React from 'react'; export default React.createContext(false);`,
    'Pending.ts': `export default Promise.resolve(false);`,
    'index.ts': `import { use } from 'react';
      import Root from './Root';
      import Pending from './Pending';
      export function useMaybe(enabled: boolean) { return enabled && use(Root); }
      export function useEarly(enabled: boolean) { if (!enabled) return false; return use(Root); }
      export function usePending() { return use(Pending); }
      export function useShadow(Root: Promise<boolean>) { return use(Root); }`,
  });
  for (const name of ['useMaybe', 'useEarly', 'usePending', 'useShadow'])
    expect(statusOf(result, name)).toBe('React API use has no rule');
});

it('refuses promises, shadowed contexts and conditional reads', () => {
  const result = portSource('react-use-refused', {
    ...files,
    'index.ts': `import { use } from 'react';
      import { Responder, PendingContext } from './Responder';
      export function usePending() { return use(PendingContext); }
      export function useShadow(Responder: Promise<boolean>) { return use(Responder); }
      export function useMaybe(enabled: boolean) { return enabled && use(Responder); }
      export function useEarly(enabled: boolean) { if (!enabled) return false; return use(Responder); }`,
  });
  for (const name of ['usePending', 'useShadow', 'useMaybe', 'useEarly'])
    expect(statusOf(result, name)).toBe('React API use has no rule');
});
