// The base of the component made of a class that draws: its inputs are the props of the class
import {
  Directive,
  ElementRef,
  Injector,
  Renderer2,
  TemplateRef,
  ViewContainerRef,
  afterEveryRender,
  computed,
  contentChild,
  contentChildren,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import type {
  AfterViewChecked,
  EmbeddedViewRef,
  OnChanges,
  OnDestroy,
  OnInit,
  SimpleChanges,
  InjectionToken,
  WritableSignal,
} from '@angular/core';
import { listenerFor, propsOf } from '@symbiote-native/engine';
import type { ISymbioteNode } from '@symbiote-native/engine';
import { ChildToken } from '@symbiote-native/engine/port-runtime';
import { drawnDescriptor, PROJECTED_SLOT } from './drawn-descriptor';
import type { IKeptProvider, IProjection } from './drawn-descriptor';
import { drawData, isDrawnElement, renderPorted } from '@symbiote-native/engine/port-runtime';
import type { IDrawing, IDrawn } from '@symbiote-native/engine/port-runtime';
import {
  PortedChild,
  collectProjectedNodes,
  withChanges,
} from './ported-props';

const CHILDREN_KEY = 'children';
const REF_KEY = 'ref';
const CAPTURE_PROP = 'onStartShouldSetResponderCapture';
const CAPTURE_EVENT = 'startShouldSetResponderCapture';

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

  // Kept apart so `draw` stays readable without holding `next` and `checked` across `resolve`
  private resolveEntry(
    element: IDrawn,
    path: string,
    context: {
      redraw: () => void;
      provide: (provider: IKeptProvider, value: unknown) => void;
      projection?: IProjection;
      resolve: (
        nested: IDrawn,
        nestedPath: string,
      ) => ReturnType<typeof drawnDescriptor>;
      pending: { next: Map<string, INested>; checked: [string, INested][] };
    },
  ): ReturnType<typeof drawnDescriptor> {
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
      instance.forceUpdate = context.redraw;
      entry = { type, instance, props: live, id: this.sequence++ };
    } else {
      for (const name of Object.keys(entry.props)) delete entry.props[name];
      Object.defineProperties(
        entry.props,
        Object.getOwnPropertyDescriptors(live),
      );
    }
    entry.nextRef = ref;
    context.pending.next.set(key, entry);
    const node = drawnDescriptor(
      renderPorted(entry.instance),
      context.resolve,
      `owner:${entry.id}`,
      { provide: context.provide, projection: context.projection },
    );
    context.pending.checked.push([key, entry]);
    return node && { ...node, key: JSON.stringify([entry.id, node.key]) };
  }

  draw(
    value: unknown,
    redraw: () => void,
    context: {
      provide: (provider: IKeptProvider, value: unknown) => void;
      projection?: IProjection;
    },
  ) {
    const pending: {
      next: Map<string, INested>;
      checked: [string, INested][];
    } = { next: new Map(), checked: [] };
    const resolve = (
      element: IDrawn,
      path: string,
    ): ReturnType<typeof drawnDescriptor> =>
      this.resolveEntry(element, path, {
        redraw,
        resolve,
        pending,
        ...context,
      });
    const node = drawnDescriptor(value, resolve, '', context);
    this.pending = pending;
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

class ProjectedWrap {
  attachedNode: ISymbioteNode | null = null;
  private forwardedRef: unknown = undefined;
  private attachedRef: unknown = undefined;
  private refRelease: (() => void) | undefined = undefined;
  private originalProps = new Map<string, unknown>();
  private appliedProps = new Map<string, unknown>();
  private appliedListeners = new Map<string, unknown>();

  constructor(
    private readonly hostRef: ElementRef,
    private readonly renderer: Renderer2,
  ) {}

  setForwardedRef(ref: unknown, self: IDrawing | undefined): void {
    this.forwardedRef = ref;
    if (ref == null) this.releaseRef();
    else if (self) this.sync(self);
  }

  private captureListenerOf(node: ISymbioteNode): unknown {
    const current = listenerFor(node, CAPTURE_EVENT);
    if (node !== this.attachedNode) return current;
    if (current === this.appliedListeners.get(CAPTURE_PROP)) {
      return this.originalProps.get(CAPTURE_PROP);
    }
    this.originalProps.set(CAPTURE_PROP, current);
    return current;
  }

  private elementOf(node: ISymbioteNode): IDrawn {
    const props: Record<string, unknown> = { ...propsOf(node) };
    if (node === this.attachedNode) {
      for (const [key, applied] of this.appliedProps) {
        if (key === CAPTURE_PROP) continue;
        if (props[key] === applied) props[key] = this.originalProps.get(key);
        else this.originalProps.set(key, props[key]);
      }
    }
    const capture = this.captureListenerOf(node);
    if (capture !== undefined) props[CAPTURE_PROP] = capture;
    return drawData({ type: node.component, props });
  }

  childrenValue(): unknown {
    const nodes = collectProjectedNodes(this.hostRef.nativeElement);
    if (nodes.length === 0) return undefined;
    if (nodes.length === 1) return this.elementOf(nodes[0]);
    return nodes.map(node => this.elementOf(node));
  }

  hasChildren(): boolean {
    return collectProjectedNodes(this.hostRef.nativeElement).length > 0;
  }

  private releaseRef(): void {
    this.refRelease?.();
    this.refRelease = undefined;
    this.attachedRef = undefined;
  }

  private attachRef(ref: unknown, node: ISymbioteNode): void {
    this.attachedRef = ref;
    if (typeof ref === 'function') {
      const cleanup: unknown = ref(node);
      this.refRelease =
        typeof cleanup === 'function' ? () => cleanup() : () => ref(null);
      return;
    }
    if (ref && typeof ref === 'object' && 'current' in ref) {
      ref.current = node;
      this.refRelease = () => {
        ref.current = null;
      };
    }
  }

  reset(): void {
    this.releaseRef();
    this.attachedNode = null;
    this.originalProps.clear();
    this.appliedProps.clear();
    this.appliedListeners.clear();
  }

  private applyProps(
    node: ISymbioteNode,
    props: Record<string, unknown>,
  ): void {
    for (const [key, value] of Object.entries(props)) {
      if (key === CHILDREN_KEY || key === REF_KEY) continue;
      if (this.appliedProps.get(key) === value) continue;
      if (!this.originalProps.has(key)) {
        const previous =
          key === CAPTURE_PROP
            ? listenerFor(node, CAPTURE_EVENT)
            : propsOf(node)[key];
        this.originalProps.set(key, previous);
      }
      this.appliedProps.set(key, value);
      this.renderer.setProperty(node, key, value);
      if (key === CAPTURE_PROP) {
        this.appliedListeners.set(key, listenerFor(node, CAPTURE_EVENT));
      }
    }
  }

  sync(self: IDrawing): void {
    const nodes = collectProjectedNodes(this.hostRef.nativeElement);
    const rendered = renderPorted(self);
    if (nodes.length !== 1 || !isDrawnElement(rendered)) {
      this.reset();
      return;
    }
    const target = nodes[0];
    if (target !== this.attachedNode) {
      this.reset();
      this.attachedNode = target;
      this.applyProps(target, rendered.props);
      this.attachRef(rendered.props[REF_KEY] ?? this.forwardedRef, target);
      return;
    }
    this.attachedNode = target;
    this.applyProps(target, rendered.props);
    const nextRef = rendered.props[REF_KEY] ?? this.forwardedRef;
    if (nextRef !== this.attachedRef) {
      this.releaseRef();
      this.attachRef(nextRef, target);
    }
  }
}

// `Kept` is the class that holds `render`; the component draws what it hands back
@Directive()
export abstract class KeptComponent
  implements AfterViewChecked, OnChanges, OnDestroy, OnInit
{
  // `never` takes the constructor of any props type: the component hands it the props it has
  abstract readonly Kept: new (props: never) => IDrawing;
  protected readonly isProjectedWrap: boolean = false;
  protected readonly hasProjectedSlot: boolean = false;
  private readonly template = contentChild(TemplateRef);
  private readonly container = inject(ViewContainerRef);
  private readonly injector = inject(Injector);
  private readonly renderer = inject(Renderer2);
  private projectionView: EmbeddedViewRef<unknown> | undefined;
  private projectionTarget: unknown;
  private projectionBefore: unknown = null;
  private projectionFound = false;
  readonly forwardedProps = input<object>();
  private readonly wrap = new ProjectedWrap(
    inject(ElementRef),
    inject(Renderer2),
  );
  private readonly explicit = signal<Record<string, unknown>>({});
  private readonly forwardedRef = signal<unknown>(undefined);
  private readonly bound = computed(() => {
    const merged: Record<string, unknown> = {
      ...this.forwardedProps(),
      ...this.explicit(),
    };
    const fallbackRef = this.forwardedRef();
    if (merged[REF_KEY] === undefined && fallbackRef !== undefined) {
      merged[REF_KEY] = fallbackRef;
    }
    return merged;
  });
  protected readonly contextSlots: Map<
    InjectionToken<unknown>,
    WritableSignal<unknown>
  > | null = null;
  private readonly projected = contentChildren(PortedChild);
  private readonly instance = signal<IDrawing | undefined>(undefined);
  private readonly redraws = signal(0);
  private readonly nested = new NestedDrawings();
  private isMounted = false;
  private hasDrawn = false;

  constructor() {
    afterEveryRender(() => {
      if (!this.isProjectedWrap) return;
      const self = this.instance();
      if (self) this.wrap.sync(self);
    });
  }

  get nativeElement(): unknown {
    return this.isProjectedWrap ? this.wrap.attachedNode : undefined;
  }

  setForwardedRef(ref: unknown): void {
    if (!this.isProjectedWrap) return;
    this.forwardedRef.set(ref);
    this.wrap.setForwardedRef(ref, this.instance());
  }

  // Read through `bound`, so a `render` that reads a prop is drawn again when the input changes
  protected readonly node = computed(() => {
    this.redraws();
    if (this.isProjectedWrap) return undefined;
    const self = this.instance();
    if (!self) return undefined;
    this.projectionBefore = null;
    const projection: IProjection = {
      found: false,
      attach: node => {
        this.projectionTarget = node;
      },
      before: node => {
        this.projectionBefore = node;
      },
    };
    const node = this.nested.draw(renderPorted(self), self.forceUpdate, {
      projection,
      provide: (provider, value) => {
        if (!this.contextSlots) return;
        const slots = this.contextSlots;
        untracked(() => provider.slot(slots).set(value));
      },
    });
    this.projectionFound = projection.found;
    this.hasDrawn = true;
    return node;
  });

  ngOnChanges(changes: SimpleChanges): void {
    this.explicit.update(current => withChanges(current, changes));
    const self = this.instance();
    if (this.isProjectedWrap && self) this.wrap.sync(self);
  }

  private childrenValue(): unknown {
    const live = this.bound();
    if (Reflect.has(live, CHILDREN_KEY)) return Reflect.get(live, CHILDREN_KEY);
    if (this.hasProjectedSlot && this.template()) return PROJECTED_SLOT;
    if (this.isProjectedWrap) return this.wrap.childrenValue();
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
      Reflect.has(live(), CHILDREN_KEY) ||
      (this.hasProjectedSlot && this.template() !== undefined) ||
      (this.isProjectedWrap ? this.wrap.hasChildren() : projected().length > 0);
    const props = new Proxy(
      {},
      {
        get: (_, key) =>
          key === CHILDREN_KEY ? readChildren() : Reflect.get(live(), key),
        has: (_, key) =>
          key === CHILDREN_KEY ? hasChildren() : Reflect.has(live(), key),
        ownKeys: () => {
          const keys = Reflect.ownKeys(live());
          return hasChildren() && !keys.includes(CHILDREN_KEY)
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
    self.forceUpdate = () => {
      this.redraws.update(count => count + 1);
      if (this.isProjectedWrap) this.wrap.sync(self);
    };
    this.instance.set(self);
    if (this.isProjectedWrap) this.wrap.sync(self);
  }

  private syncProjection(): void {
    const template = this.template();
    if (!this.projectionFound || !template || !this.projectionTarget) {
      this.projectionView?.destroy();
      this.projectionView = undefined;
      return;
    }
    if (!this.projectionView) {
      this.projectionView = this.container.createEmbeddedView(
        template,
        undefined,
        { injector: this.injector },
      );
      this.projectionView.detectChanges();
    }
    for (const root of this.projectionView.rootNodes)
      this.renderer.insertBefore(
        this.projectionTarget,
        root,
        this.projectionBefore,
      );
  }
  ngAfterViewChecked(): void {
    if (this.isProjectedWrap) {
      const self = this.instance();
      if (self) this.wrap.sync(self);
      if (this.isMounted) self?.reportUpdated();
      else self?.reportMounted();
      this.isMounted = true;
      return;
    }
    if (!this.hasDrawn) return;
    this.hasDrawn = false;
    this.syncProjection();
    this.nested.commit();
    if (this.isMounted) this.instance()?.reportUpdated();
    else this.instance()?.reportMounted();
    this.isMounted = true;
  }

  ngOnDestroy(): void {
    this.instance()?.componentWillUnmount?.();
    this.projectionView?.destroy();
    if (this.isProjectedWrap) this.wrap.reset();
    this.nested.dispose();
  }
}
