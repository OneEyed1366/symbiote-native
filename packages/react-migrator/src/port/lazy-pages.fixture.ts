import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { expect } from 'vitest';

export const LAZY_PAGES = {
  'pages.tsx': `
    import { Children, cloneElement, isValidElement, useState } from 'react';
    import type { ReactNode } from 'react';
    import { View } from 'react-native';
    type IPageProps = { style?: { opacity: number } };
    export function usePages(children: ReactNode) {
      const [lastVisible, setLastVisible] = useState(0);
      const pages = Children.toArray(children);
      return {
        selectNext: () => setLastVisible(1),
        pages: pages.map((page, index) => {
          if (!isValidElement<IPageProps>(page)) return null;
          if (index > lastVisible) return <View key={page.key} testID="placeholder" />;
          return cloneElement(page, { style: { opacity: 0.5 } });
        }),
      };
    }
  `,
  'index.tsx': `
    import type { ReactNode } from 'react';
    import { View } from 'react-native';
    import { usePages } from './pages';
    function Pager({ children }: { children: ReactNode }) {
      const { pages, selectNext } = usePages(children);
      return <View testID="pager" onLayout={selectNext}>{pages}</View>;
    }
    export function App() {
      return <Pager><View key="first" testID="first" /><View key="second" testID="second" /></Pager>;
    }
  `,
};

const tick = (): Promise<void> =>
  new Promise(resolve => setTimeout(resolve, 0));

let recorded: ReturnType<typeof installRecordingFabric> | undefined;

export async function expectLazySelection(
  mount: () => void,
  unmount: () => void,
) {
  recorded ??= installRecordingFabric();
  const fabric = recorded;
  fabric.reset();
  const live = createLiveTree(fabric);
  const find = (testID: string) =>
    live.findLive(live.appRoot(), node => node.props.testID === testID);
  try {
    mount();
    await tick();
    const first = find('first');
    expect(first?.payload.opacity).toBe(0.5);
    expect(find('placeholder')?.props.testID).toBe('placeholder');
    expect(fabric.find(node => node.props.testID === 'second')).toBeUndefined();

    fabric.fireEvent(Object(find('pager')?.instanceHandle), 'topLayout', {});
    await tick();
    expect(find('placeholder')).toBeUndefined();
    expect(find('second')?.payload.opacity).toBe(0.5);
    expect(find('first')?.handle).toBe(first?.handle);
  } finally {
    unmount();
  }
}
