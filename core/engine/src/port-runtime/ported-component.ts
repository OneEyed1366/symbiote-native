const SCROLL_HOSTS = ['scroll-view', 'horizontal-scroll-view'] as const;
type IScrollHost = (typeof SCROLL_HOSTS)[number];
export const isScrollHost = (name: string): name is IScrollHost =>
  SCROLL_HOSTS.some(host => host === name);

// What a kept class extends in place of `React.Component`: its `props`, `defaultProps` behind them
export type IDrawn = {
  // A view name, or the component of another class
  type: string | object;
  // The arrow types an inline `ref`, `object` takes the narrower one upstream casts to
  props: {
    ref?: ((node: unknown) => void) | object | string;
    [name: string]: unknown;
  };
  children?: unknown;
  key?: string | null;
};

// `render` hands back an element, a list of them for a fragment, or nothing.
// The component of the class reports its moments, the class hears them as React tells them
export type IDrawing = {
  readonly props: object;
  render(): unknown;
  forceUpdate: () => void;
  reportMounted(): void;
  reportUpdated(): void;
  componentWillUnmount?(): void;
};

const DRAWN = new WeakSet<object>();

export function readElementKey(props?: object): string | null {
  const key: unknown =
    props === undefined ? undefined : Reflect.get(props, 'key');
  if (key === null) return 'null';
  switch (typeof key) {
    case 'string':
    case 'number':
    case 'bigint':
      return String(key);
    default:
      return null;
  }
}

// An element as data, told apart from what the framework built: a helper hands it out like JSX
export function drawData(element: IDrawn): IDrawn {
  const key =
    element.key === undefined ? readElementKey(element.props) : element.key;
  const props = Object.hasOwn(element.props, 'key')
    ? { ...element.props }
    : element.props;
  if (props !== element.props) delete props.key;
  const keyed = { ...element, key, props };
  DRAWN.add(keyed);
  return keyed;
}

// An element among the children, told apart from what the framework itself built
export const isDrawnElement = (value: unknown): value is IDrawn =>
  typeof value === 'object' && value !== null && DRAWN.has(value);

// Not `mergeProps`: React takes the default for a prop that is there but `undefined`
function filled<TProps>(live: TProps, defaults: object | undefined): TProps;
function filled(live: unknown, defaults: object | undefined): unknown {
  if (defaults === undefined || typeof live !== 'object' || live === null)
    return live;
  const has = (key: PropertyKey): boolean =>
    Reflect.has(live, key) || Reflect.has(defaults, key);
  const read = (key: PropertyKey): unknown => {
    const value: unknown = Reflect.get(live, key);
    return value === undefined ? Reflect.get(defaults, key) : value;
  };
  return new Proxy(
    {},
    {
      get: (_, key) => read(key),
      has: (_, key) => has(key),
      ownKeys: () => [
        ...new Set([...Reflect.ownKeys(live), ...Reflect.ownKeys(defaults)]),
      ],
      getOwnPropertyDescriptor: (_, key) =>
        has(key)
          ? { enumerable: true, configurable: true, get: () => read(key) }
          : undefined,
    },
  );
}

type IUpdate<TProps, TState> =
  | Partial<TState>
  | ((
      state: Readonly<TState>,
      props: Readonly<TProps>,
    ) => Partial<TState> | null)
  | null;

const FUNCTION_STATIC_KEYS = [
  'length',
  'name',
  'prototype',
  'arguments',
  'caller',
] as const;
type IFunctionStaticKey = (typeof FUNCTION_STATIC_KEYS)[number];
const FUNCTION_STATICS: ReadonlySet<PropertyKey> = new Set<IFunctionStaticKey>(
  FUNCTION_STATIC_KEYS,
);

// Copies static fields and methods from a kept class onto its exported wrapper component
export function copyStatics<TTarget extends object, TSource extends object>(
  target: TTarget,
  source: TSource,
): TTarget & Omit<TSource, 'prototype'>;
export function copyStatics(target: object, source: object): object {
  let current: object | null = source;
  while (
    current !== null &&
    current !== PortedComponent &&
    current !== Function.prototype &&
    current !== Object.prototype
  ) {
    for (const key of Reflect.ownKeys(current)) {
      if (FUNCTION_STATICS.has(key) || Object.hasOwn(target, key)) continue;
      const descriptor = Object.getOwnPropertyDescriptor(current, key);
      if (descriptor) Object.defineProperty(target, key, descriptor);
    }
    current = Object.getPrototypeOf(current);
  }
  return target;
}

export class PortedComponent<TProps = object, TState = object> {
  static defaultProps: object | undefined;
  readonly props: TProps;
  state!: Readonly<TState>;
  // What `componentDidUpdate` gets as the previous pair
  private seen: [TProps, Readonly<TState>] | undefined;

  componentDidMount?(): void;
  componentDidUpdate?(prevProps: TProps, prevState: Readonly<TState>): void;
  componentWillUnmount?(): void;

  constructor(props: TProps) {
    this.props = filled(props, new.target.defaultProps);
  }

  // Draws again after a change nothing tracks, the component of the class says how
  forceUpdate = (): void => {};

  // Merged at once, so a read after it sees the new state
  setState(update: IUpdate<TProps, TState>, callback?: () => void): void {
    const next =
      typeof update === 'function' ? update(this.state, this.props) : update;
    if (next === null) {
      callback?.();
      return;
    }
    this.state = Object.assign({}, this.state, next);
    this.forceUpdate();
    callback?.();
  }

  // React derives state from props right before each render, including the first one
  applyDerivedState(): void {
    const ctor: unknown = this.constructor;
    if (typeof ctor !== 'function') return;
    const derive: unknown = Reflect.get(ctor, 'getDerivedStateFromProps');
    if (typeof derive !== 'function') return;
    const next: unknown = Reflect.apply(derive, ctor, [this.props, this.state]);
    if (typeof next === 'object' && next !== null) {
      this.state = Object.assign({}, this.state, next);
    }
  }

  reportMounted(): void {
    this.seen = [{ ...this.props }, this.state];
    this.componentDidMount?.();
  }

  reportUpdated(): void {
    const before = this.seen;
    this.seen = [{ ...this.props }, this.state];
    if (before) this.componentDidUpdate?.(...before);
  }

  // What `render` hands back in place of an element, typed so its `ref` has a parameter type
  drawn: (element: IDrawn) => IDrawn = drawData;
}

// A kept render under React runs after `getDerivedStateFromProps` has merged into `state`
export function renderPorted(self: IDrawing): unknown {
  if (self instanceof PortedComponent) self.applyDerivedState();
  return self.render();
}
