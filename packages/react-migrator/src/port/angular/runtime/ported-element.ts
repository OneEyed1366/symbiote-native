// The base of a ported component with a native view, copied next to a port that has one
import {
  Directive,
  Injector,
  ViewChild,
  computed,
  inject,
  runInInjectionContext,
  signal,
} from '@angular/core';
import type { DoCheck, OnChanges, OnInit, Signal, SimpleChanges } from '@angular/core';
import { SymbioteElement, SymbioteHostPropsDirective, anchorHostStyle } from '@symbiote-native/angular';

// `SymbioteElement` declares the inputs every tag takes, which stands in for React's `...props`
@Directive()
export abstract class PortedElement<TProps extends object, TScope>
  extends SymbioteElement
  implements DoCheck, OnChanges, OnInit
{
  private readonly bound = signal<Partial<TProps>>({});
  private readonly anchorStyle = signal<unknown>(undefined);
  private readonly injector = inject(Injector);
  @ViewChild(SymbioteHostPropsDirective) private inner?: SymbioteHostPropsDirective;

  // A `class` on this element resolves onto its host, which paints nothing, so it joins `style`
  private readonly props: Signal<Partial<TProps>> = computed(() => {
    const own = this.bound();
    const fromClass = this.anchorStyle();
    if (fromClass === undefined) return own;
    const ownStyle = 'style' in own ? own.style : undefined;
    return Object.assign({}, own, { style: [fromClass, ownStyle] });
  });

  scope!: TScope;

  // Angular checks a required input in a template only, so a dynamic creation fails here, on use
  static required<TValue>(value: TValue | undefined, name: string): TValue {
    if (value === undefined) throw new Error(`the required input \`${name}\` was not set`);
    return value;
  }

  protected abstract setup(props: Signal<Partial<TProps>>): TScope;

  // The native view a parent reaches, as React's forwarded ref did
  get nativeElement(): unknown {
    return this.inner?.node;
  }

  // Not forwarded to the host as a tag directive does: `setup` decides what the native view takes
  override ngOnChanges(changes: SimpleChanges): void {
    const changed = Object.entries(changes).map(([name, change]) => [name, change.currentValue]);
    this.bound.update(current => ({ ...current, ...Object.fromEntries(changed) }));
  }

  // Here, not in the constructor: React's first render already holds the props
  ngOnInit(): void {
    this.scope = runInInjectionContext(this.injector, () => this.setup(this.props));
  }

  // A `class` never shows in `ngOnChanges`; `anchorHostStyle` reads the stored prop, one object
  // until the class changes, so comparing it by reference settles
  ngDoCheck(): void {
    this.anchorStyle.set(anchorHostStyle(this.host));
  }
}
