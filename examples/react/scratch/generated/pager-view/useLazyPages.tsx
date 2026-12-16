import { Children, isValidElement, useState, type ReactNode } from 'react';
type LazyPagesOptions = {
  lazy: boolean;
  preloadDistance: number;
  initialPage: number;
  children: ReactNode;
  renderPlaceholder?: (index: number) => ReactNode;
};
const pageKey = (child: ReactNode) => String(isValidElement(child) ? child.key : undefined);
export function useLazyPages({
  lazy,
  preloadDistance,
  initialPage,
  children,
  renderPlaceholder
}: LazyPagesOptions) {
  const [current, setCurrent] = useState(initialPage);
  const [mountedKeys, setMountedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const pages = lazy ? Children.toArray(children) : [];
  const keys = pages.map(pageKey);
  const distance = Math.max(preloadDistance, 0) + 1;
  const mountNear = (mounted: ReadonlySet<string>, position: number) => {
    const next = new Set(keys.filter((key, index) => mounted.has(key) || Math.abs(index - position) < distance));
    const unchanged = next.size === mounted.size && [...mounted].every(key => next.has(key));
    return unchanged ? mounted : next;
  };
  if (lazy) {
    const next = mountNear(mountedKeys, current);
    if (next !== mountedKeys) {
      setMountedKeys(next);
    }
  }
  return {
    children: lazy ? pages.map((page, index) => mountedKeys.has(pageKey(page)) ? page : <view key={pageKey(page)}>{renderPlaceholder?.(index)}</view>) : children,
    setCurrent: lazy ? setCurrent : undefined,
    onScroll: (position: number, offset: number, isDragging: boolean) => {
      if (lazy && isDragging) {
        setMountedKeys(mounted => mountNear(mounted, position + offset));
      }
    },
    onSelect: (index: number) => {
      if (lazy) {
        setCurrent(index);
      }
    }
  };
}
