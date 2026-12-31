import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

it('keeps the props of retained React Native wrappers while moving FlatList and its props', () => {
  const run = portSource(
    'retained-scroll-props',
    {
      'index.ts': `
        import type { ScrollViewProps as Options, FlatListProps as Rows } from 'react-native';
        import { ScrollView as Scroller, FlatList as List, RefreshControl as Refresh, type RefreshControlProps as Pull } from 'react-native';
        export const controls = [Scroller, List, Refresh];
        export type ListProps<T> = Rows<T>;
        export function scroll({ refreshControl, disableScrollViewPanResponder }: Options) {
          return { refreshControl, disableScrollViewPanResponder };
        }
        export function refresh(props: Pull): import('react-native').RefreshControlProps {
          return props;
        }`,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(run.outDir, PORT_TARGET.react)).toEqual([]);
  const code = readFileSync(join(run.outDir, 'index.ts'), 'utf8');
  expect(code).toMatch(
    /\bRefreshControlProps as Pull[^}]*} from ['"]react-native['"]/,
  );
  expect(code).toMatch(
    /\bFlatList as List[^}]*} from ['"]@symbiote-native\/react['"]/,
  );
  expect(code).toContain('IFlatListProps as Rows');
});

it.each(Object.values(PORT_TARGET))(
  'uses the available scroll type for a type-only module on %s',
  target => {
    const run = portSource(
      `unpaired-scroll-props-${target}`,
      {
        'index.ts': `import type { ScrollViewProps as Options } from 'react-native';
          export type ScrollOptions = Options;`,
      },
      target,
    );
    const code = readFileSync(join(run.outDir, 'index.ts'), 'utf8');
    let name = 'IScrollViewProps';
    if (target === PORT_TARGET.angular) name = 'ScrollViewProps';
    if (target === PORT_TARGET.vueSfc || target === PORT_TARGET.vueTsx) {
      name = 'IScrollViewWrapperProps';
    }
    expect(code).toContain(`{ ${name} as Options }`);
  },
);
