// The base of a ported component with a native view, copied next to a port that has one
import {
  DestroyRef,
  Directive,
  Injector,
  ViewChild,
  computed,
  inject,
  input,
  runInInjectionContext,
  signal,
} from '@angular/core';
import type {
  AfterViewChecked,
  DoCheck,
  OnChanges,
  OnInit,
  Signal,
  SimpleChanges,
} from '@angular/core';
import {
  SymbioteElement,
  SymbioteHostPropsDirective,
  anchorHostStyle,
} from '@symbiote-native/angular';
import { whenCommitted, type ISymbioteNode } from '@symbiote-native/engine';
import {
  collectProjectedNodes,
  handOver,
  requiredInput,
  withChanges,
} from './ported-props';
import type { PortedChild } from './ported-props';

// `SymbioteElement` declares the inputs every tag takes, which stands in for React's `...props`
@Directive()
export abstract class PortedElement<TProps extends object, TScope>
  extends SymbioteElement
  implements AfterViewChecked, DoCheck, OnChanges, OnInit
{
  private readonly bound = signal<Partial<TProps>>({});
  private readonly anchorStyle = signal<unknown>(undefined);
  private readonly injector = inject(Injector);
  @ViewChild(SymbioteHostPropsDirective)
  private inner?: SymbioteHostPropsDirective;

  // What a ported parent hands on in place of a spread, typed by this component's own props
  readonly forwardedProps = input<Partial<TProps>>();

  // A `class` on this element resolves onto its host, which paints nothing, so it joins `style`,
  // and so does `styleProp`, which is how an array reaches a React `style` prop
  private readonly props: Signal<Partial<TProps>> = computed(() => {
    const own = { ...this.forwardedProps(), ...this.bound() };
    const fromClass = this.anchorStyle();
    const asked = 'styleProp' in own ? own.styleProp : undefined;
    if (fromClass === undefined && asked === undefined) return own;
    const ownStyle = 'style' in own ? own.style : undefined;
    return Object.assign({}, own, { style: [fromClass, ownStyle, asked] });
  });

  scope!: TScope;

  static required = requiredInput;

  protected readonly handOver = handOver;

  protected hostRef(attach: (node: ISymbioteNode | null) => void) {
    let current: ISymbioteNode | null = null;
    let cancel: (() => void) | undefined;
    let isAttached = false;
    const detach = () => {
      cancel?.();
      cancel = undefined;
      current = null;
      if (!isAttached) return;
      isAttached = false;
      attach(null);
    };
    inject(DestroyRef).onDestroy(detach);
    return (node: ISymbioteNode | null) => {
      if (current === node) return;
      if (node === null) {
        detach();
        return;
      }
      cancel?.();
      cancel = undefined;
      current = node;
      cancel = whenCommitted(node, () => {
        isAttached = true;
        attach(node);
      });
    };
  }

  // A reader of its children overrides this with a query of them
  protected readonly registered: Signal<readonly PortedChild[]> = signal([]);

  protected readonly tracksProjected: boolean = false;
  private readonly projected = signal<readonly ISymbioteNode[]>([]);
  private lastProjected: readonly ISymbioteNode[] = [];

  private syncProjected(): void {
    const nodes = collectProjectedNodes(this.host.nativeElement);
    const same =
      nodes.length === this.lastProjected.length &&
      nodes.every((node, index) => node === this.lastProjected[index]);
    if (same) return;
    this.lastProjected = nodes;
    this.projected.set(nodes);
  }

  protected abstract setup(
    props: Signal<Partial<TProps>>,
    registered: Signal<readonly PortedChild[]>,
    projected: Signal<readonly ISymbioteNode[]>,
  ): TScope;

  // The native view a parent reaches, as React's forwarded ref did
  get nativeElement(): unknown {
    return this.inner?.node;
  }

  // Not forwarded to the host as a tag directive does: `setup` decides what the native view takes
  override ngOnChanges(changes: SimpleChanges): void {
    this.bound.update(current => withChanges(current, changes));
  }

  // Here, not in the constructor: React's first render already holds the props
  ngOnInit(): void {
    if (this.tracksProjected) this.syncProjected();
    this.scope = runInInjectionContext(this.injector, () =>
      this.setup(this.props, this.registered, this.projected),
    );
  }

  // A `class` never shows in `ngOnChanges`; `anchorHostStyle` reads the stored prop, one object
  // until the class changes, so comparing it by reference settles
  ngDoCheck(): void {
    this.anchorStyle.set(anchorHostStyle(this.host));
    if (this.tracksProjected) this.syncProjected();
  }

  ngAfterViewChecked(): void {
    if (this.tracksProjected) this.syncProjected();
  }
}
