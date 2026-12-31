import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

it.each(Object.values(PORT_TARGET))(
  'keeps the FlatList component and scrollable instance distinct in %s',
  target => {
    const port = portSource(
      `flat-list-instance/${target}`,
      {
        'index.ts': `
          import { FlatList as Rows } from 'react-native';
          export const List = Rows;
          export function jump(list: Rows<string>) {
            list.scrollToOffset({ offset: 24, animated: false });
          }
          export function read<Rows>(row: Rows): Rows { return row; }
        `,
      },
      target,
    );
    expect(statusOf(port, 'jump')).toBe('ported');
    expect(statusOf(port, 'List')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
