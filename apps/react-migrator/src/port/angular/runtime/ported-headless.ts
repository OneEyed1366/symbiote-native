// The base of a ported component with no native view, copied next to a port that has one
import {
  Directive,
  Injector,
  inject,
  runInInjectionContext,
  signal,
} from '@angular/core';
import type { OnChanges, OnInit, Signal, SimpleChanges } from '@angular/core';
import { PortedChild, requiredInput, withChanges } from './ported-props';

// Takes none of the inputs of a view, so a prop of the package may carry any name
@Directive()
export abstract class PortedHeadless<TProps extends object, TScope>
  implements OnChanges, OnInit, PortedChild
{
  private readonly bound = signal<Partial<TProps>>({});
  private readonly injector = inject(Injector);

  // What a reader of its children sees of this one
  readonly childProps = this.bound.asReadonly();

  // A reader of its children overrides this with a query of them
  protected readonly registered: Signal<readonly PortedChild[]> = signal([]);

  scope!: TScope;

  static required = requiredInput;

  protected abstract setup(
    props: Signal<Partial<TProps>>,
    registered: Signal<readonly PortedChild[]>,
  ): TScope;

  ngOnChanges(changes: SimpleChanges): void {
    this.bound.update(current => withChanges(current, changes));
  }

  // Here, not in the constructor: React's first render already holds the props
  ngOnInit(): void {
    this.scope = runInInjectionContext(this.injector, () =>
      this.setup(this.bound.asReadonly(), this.registered),
    );
  }
}
