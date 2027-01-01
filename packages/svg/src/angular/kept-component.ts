// The base of the component made of a class that draws: its inputs are the props of the class
import {
  Directive,
  computed,
  contentChildren,
  input,
  signal,
} from '@angular/core';
import type {
  AfterViewChecked,
  OnChanges,
  OnDestroy,
  OnInit,
  SimpleChanges,
} from '@angular/core';
import { ChildToken } from '@symbiote-native/engine/port-runtime';
import { drawnDescriptor } from './drawn-descriptor';
import type { IDrawing, IDrawn } from '@symbiote-native/engine/port-runtime';
import { PortedChild, withChanges } from './ported-props';

const CHILDREN_KEY = 'children';

type INested = {
  type: object;
  props: Record<string, unknown>;
  instance: IDrawing;
  id: number;
  ref?: unknown;
  nextRef?: unknown;
  release?: () => void;
};

function bindInstance(entry: INested, ref: unknown): void {
  entry.ref = ref;
  if (typeof ref === 'function') {
    const cleanup: unknown = ref(entry.instance);
    entry.release =
      typeof cleanup === 'function' ? () => cleanup() : () => ref(null);
  } else if (ref && typeof ref === 'object' && 'current' in ref) {
    ref.current = entry.instance;
    entry.release = () => {
      ref.current = null;
    };
  }
}

class NestedDrawings {
  private mounted = new Map<string, INested>();
  private pending:
    { next: Map<string, INested>; checked: [string, INested][] } | undefined;
  private sequence = 0;

  draw(value: unknown, redraw: () => void) {
    const next = new Map<string, INested>();
    const resolve = (
      element: IDrawn,
      path: string,
    ): ReturnType<typeof drawnDescriptor> => {
      const { type, children, props } = element;
      if (
        typeof type !== 'function' ||
        !('Kept' in type) ||
        typeof type.Kept !== 'function'
      ) {
        throw new Error('expected a ported class under a native view');
      }
      const key = `${path}/${JSON.stringify(element.key)}`;
      const previous = this.mounted.get(key);
      const { ref, ...live } = props;
      if (children !== undefined) live.children = children;
      let entry = previous;
      if (!entry || entry.type !== type) {
        const instance: IDrawing = Reflect.construct(type.Kept, [live]);
        instance.forceUpdate = redraw;
        entry = { type, instance, props: live, id: this.sequence++ };
      } else {
        for (const name of Object.keys(entry.props)) delete entry.props[name];
        Object.defineProperties(
          entry.props,
          Object.getOwnPropertyDescriptors(live),
        );
      }
      entry.nextRef = ref;
      next.set(key, entry);
      const node = drawnDescriptor(
        entry.instance.render(),
        resolve,
        `owner:${entry.id}`,
      );
      checked.push([key, entry]);
      return node && { ...node, key: JSON.stringify([entry.id, node.key]) };
    };
    const checked: [string, INested][] = [];
    const node = drawnDescriptor(value, resolve);
    this.pending = { next, checked };
    return node;
  }

  commit(): void {
    if (!this.pending) return;
    const { next, checked } = this.pending;
    this.pending = undefined;
    const previous = this.mounted;
    this.mounted = next;
    for (const [key, entry] of previous) {
      const isRemoved = next.get(key) !== entry;
      if (isRemoved || entry.ref !== entry.nextRef) {
        entry.release?.();
        delete entry.release;
      }
      if (isRemoved) entry.instance.componentWillUnmount?.();
    }
    for (const [key, entry] of checked) {
      if (previous.get(key) === entry) entry.instance.reportUpdated();
      else entry.instance.reportMounted();
      if (entry.ref !== entry.nextRef) bindInstance(entry, entry.nextRef);
    }
  }

  dispose(): void {
    this.pending = { next: new Map(), checked: [] };
    this.commit();
  }
}

// `Kept` is the class that holds `render`; the component draws what it hands back
@Directive()
export abstract class KeptComponent
  implements AfterViewChecked, OnChanges, OnDestroy, OnInit
{
  // `never` takes the constructor of any props type: the component hands it the props it has
  abstract readonly Kept: new (props: never) => IDrawing;
  readonly forwardedProps = input<object>();
  private readonly explicit = signal<Record<string, unknown>>({});
  private readonly bound = computed(() => ({
    ...this.forwardedProps(),
    ...this.explicit(),
  }));
  private readonly projected = contentChildren(PortedChild);
  private readonly instance = signal<IDrawing | undefined>(undefined);
  private readonly redraws = signal(0);
  private readonly nested = new NestedDrawings();
  private isMounted = false;
  private hasDrawn = false;

  // Read through `bound`, so a `render` that reads a prop is drawn again when the input changes
  protected readonly node = computed(() => {
    this.redraws();
    const self = this.instance();
    if (!self) return undefined;
    const node = this.nested.draw(self.render(), self.forceUpdate);
    this.hasDrawn = true;
    return node;
  });

  ngOnChanges(changes: SimpleChanges): void {
    this.explicit.update(current => withChanges(current, changes));
  }

  private childrenValue(): unknown {
    const live = this.bound();
    if (Reflect.has(live, CHILDREN_KEY)) return Reflect.get(live, CHILDREN_KEY);
    const items = this.projected();
    return items.length > 0
      ? items.map(child => new ChildToken(child.childProps()))
      : undefined;
  }

  ngOnInit(): void {
    const live = this.bound;
    const projected = this.projected;
    const readChildren = () => this.childrenValue();
    const hasChildren = () =>
      Reflect.has(live(), CHILDREN_KEY) || projected().length > 0;
    const props = new Proxy(
      {},
      {
        get: (_, key) =>
          key === CHILDREN_KEY ? readChildren() : Reflect.get(live(), key),
        has: (_, key) =>
          key === CHILDREN_KEY ? hasChildren() : Reflect.has(live(), key),
        ownKeys: () => {
          const keys = Reflect.ownKeys(live());
          return projected().length > 0 && !keys.includes(CHILDREN_KEY)
            ? [...keys, CHILDREN_KEY]
            : keys;
        },
        getOwnPropertyDescriptor: (_, key) => {
          if (key === CHILDREN_KEY && hasChildren()) {
            return { enumerable: true, configurable: true, get: readChildren };
          }
          return Reflect.has(live(), key)
            ? {
                enumerable: true,
                configurable: true,
                get: () => Reflect.get(live(), key),
              }
            : undefined;
        },
      },
    );
    const self: IDrawing = Reflect.construct(this.Kept, [props]);
    self.forceUpdate = () => this.redraws.update(count => count + 1);
    this.instance.set(self);
  }

  ngAfterViewChecked(): void {
    if (!this.hasDrawn) return;
    this.hasDrawn = false;
    this.nested.commit();
    if (this.isMounted) this.instance()?.reportUpdated();
    else this.instance()?.reportMounted();
    this.isMounted = true;
  }

  ngOnDestroy(): void {
    this.instance()?.componentWillUnmount?.();
    this.nested.dispose();
  }
}
