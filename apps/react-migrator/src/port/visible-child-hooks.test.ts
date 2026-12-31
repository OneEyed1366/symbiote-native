import '../slow-compile.fixture';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const VISIBLE_PAGES = `
  import { Children, isValidElement, useState, type ReactNode } from 'react';
  import { View } from 'react-native';

  type IOptions = { children: ReactNode; limit: number };
  const keyOf = (page: ReactNode) => isValidElement(page) ? page.key : null;

  export function useVisiblePages({ children, limit }: IOptions) {
    const [visible, setVisible] = useState(limit);
    const pages = Children.toArray(children);
    return {
      children: pages.map((page, index) => index < visible ? page : <View key={keyOf(page)} />),
      showAll: () => setVisible(pages.length),
    };
  }
`;

const CHILDREN_READER = `
  import { Children, type ReactNode } from 'react';
  import { View } from 'react-native';

  export function wrapPages(pages?: ReactNode) {
    return Children.map(pages, page => <View>{page}</View>);
  }
  export const wrapPair = () => wrapPages(['one', 'two']);
`;

describe('children returned from a hook for display', () => {
  it.each([PORT_TARGET.angular, PORT_TARGET.svelte])(
    'accepts arrays in a children reader on %s',
    target => {
      const result = portSource(
        `visible-child-reader-${target}`,
        { 'index.tsx': CHILDREN_READER },
        target,
      );
      expect(statusOf(result, 'wrapPages')).toBe('ported');
      expect(typecheckPort(result.outDir, target)).toEqual([]);
    },
  );
  it.each([PORT_TARGET.angular, PORT_TARGET.svelte])(
    'ports visible pages to %s',
    target => {
      const result = portSource(
        `visible-child-hooks-${target}`,
        { 'index.tsx': VISIBLE_PAGES },
        target,
      );
      expect(statusOf(result, 'useVisiblePages')).toBe('ported');
      expect(typecheckPort(result.outDir, target)).toEqual([]);
    },
  );

  it('replaces the placeholder with the keyed page on Angular', async () => {
    const result = portSource(
      'visible-child-hooks-angular-runtime',
      { 'index.tsx': VISIBLE_PAGES },
      PORT_TARGET.angular,
    );
    const { injectVisiblePages } = await import(
      /* @vite-ignore */ `${result.outDir}/index.ts`
    );
    const { drawData } = await import(
      /* @vite-ignore */ `${result.outDir}/ported-component.ts`
    );
    const { isValidElement } = await import(
      /* @vite-ignore */ `${result.outDir}/children.ts`
    );
    const page = drawData({
      type: 'view',
      props: { key: 'last', testID: 'page' },
    });
    const visible = injectVisiblePages({ children: [page], limit: 0 });
    const [placeholder] = visible().children;
    expect(isValidElement(placeholder)).toBe(true);
    expect(placeholder.props).toEqual({});
    visible().showAll();
    const [revealed] = visible().children;
    expect(revealed.props.testID).toBe('page');
    expect(revealed.key).toBe(placeholder.key);
  });
});
