type IResolveTextChildrenOptions<TChild, TWrapped, TMapped> = {
  count: (children: TChild) => number;
  map: (
    children: TChild,
    fn: (child: TChild) => TChild | TWrapped,
  ) => TMapped;
  wrapText: (text: string) => TWrapped;
};

export function resolveTextChildren<TChild, TWrapped, TMapped>(
  children: TChild,
  container: boolean,
  options: IResolveTextChildrenOptions<TChild, TWrapped, TMapped>,
): TChild | TWrapped | TMapped | null {
  const { count, map, wrapText } = options;
  if (typeof children === 'string' || typeof children === 'number') {
    return container ? wrapText(String(children)) : null;
  }
  if (count(children) > 1 || Array.isArray(children)) {
    return map(children, child =>
      typeof child === 'string' || typeof child === 'number'
        ? wrapText(String(child))
        : child,
    );
  }
  return children;
}
