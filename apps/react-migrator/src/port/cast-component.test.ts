import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

it.each(Object.values(PORT_TARGET))(
  'keeps the generic parameter in a cast row on %s',
  target => {
    const port = portSource(
      `cast-generic/${target}`,
      {
        'index.tsx': `
      import { View } from 'react-native';
      import type { ReactElement } from 'react';
      export const Row = ((props) => {
        const { item, label } = props;
        return <View testID={label(item)} />;
      }) as <ItemT>(props: { item: ItemT; label: (value: ItemT) => string }) => ReactElement | null;`,
      },
      target,
    );
    expect(statusOf(port, 'Row')).toBe('ported');
    if (target === PORT_TARGET.vueSfc || target === PORT_TARGET.svelte) {
      const file = target === PORT_TARGET.vueSfc ? 'Row.vue' : 'Row.svelte';
      const script = readFileSync(join(port.outDir, file), 'utf8');
      expect(script).toMatch(/generics?="ItemT"/);
      expect(script).toContain('item: ItemT');
      expect(script).toContain('(value: ItemT) => string');
    }
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
  'keeps a default item type and typed callbacks in a cast list on %s',
  target => {
    const port = portSource(
      `cast-default-item/${target}`,
      {
        'index.tsx': `
          import { View } from 'react-native';
          import type { ReactElement } from 'react';
          export const Row = ((props) => {
            const { item, label } = props;
            const format = (value: string) => value.trim();
            return <View testID={format(label(item))} />;
          }) as <ItemT = string>(props: { item: ItemT; label: (value: ItemT) => string }) => ReactElement;`,
      },
      target,
    );
    expect(statusOf(port, 'Row')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
    const file = target === PORT_TARGET.vueSfc ? 'Row.vue' : 'Row.svelte';
    expect(readFileSync(join(port.outDir, file), 'utf8')).toMatch(
      /generics?="ItemT = string"/,
    );
  },
);

const source = `
  import { View } from 'react-native';
  import type { ReactElement } from 'react';
  export const Row = ((props) => {
    const { label } = props;
    return <View testID={label} />;
  }) as (props: { label: string }) => ReactElement | null;`;

it.each(Object.values(PORT_TARGET))(
  'keeps the props of a component declared through a function cast in %s',
  target => {
    const port = portSource(
      `cast-component/${target}`,
      { 'index.tsx': source },
      target,
    );
    expect(statusOf(port, 'Row')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
