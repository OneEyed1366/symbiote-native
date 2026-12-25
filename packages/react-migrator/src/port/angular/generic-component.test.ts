import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('keeps the list item type in both setup and the Angular inputs', () => {
  const source = [
    "import { View } from 'react-native';",
    "import type { PropsWithChildren } from 'react';",
    'type ListProps<T> = { data: T[]; renderScrollComponent?: () => void };',
    'export const LegacyFlatList = <ItemT,>(',
    "  props: PropsWithChildren<Omit<ListProps<ItemT>, 'renderScrollComponent'>>",
    ') => {',
    '  return <View testID={String(props.data.length)} />;',
    '};',
    'export function Row<T extends string = string>({ label }: { label: T }) {',
    '  return <View testID={label} />;',
    '}',
  ].join('\n');
  const port = portSource(
    'angular-generic-component',
    { 'index.tsx': source },
    PORT_TARGET.angular,
  );
  expect(statusOf(port, 'LegacyFlatList')).toBe('ported');
  expect(statusOf(port, 'Row')).toBe('ported');
  buildAngularPort(port.outDir, ['index.ts'], `${port.outDir}-aot`);
  const output = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
  expect(output).toContain('class Row<T extends string = string>');
  expect(output).toContain('function setupRow<T extends string = string>');
});
