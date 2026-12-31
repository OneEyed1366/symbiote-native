import {
  Component,
  computed,
  inject,
  Injector,
  input,
  runInInjectionContext,
} from '@angular/core';
import type { OnInit } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';

type ISetup<P> = () => (props: P) => {
  ref: unknown;
  props: object;
  children: unknown[];
};

function textChildren(child: unknown): string[] {
  if (Array.isArray(child)) return child.flatMap(textChildren);
  if (child == null || typeof child === 'boolean') return [];
  if (typeof child === 'string' || typeof child === 'number')
    return [String(child)];
  throw new TypeError('Expected text inside the factory component');
}

@Component({
  selector: 'factory-text-body',
  standalone: true,
  imports: [DescriptorOutlet],
  template: '<symbiote-descriptor-outlet [node]="node()" />',
})
export class FactoryTextBody<P extends object> implements OnInit {
  readonly setup = input.required<ISetup<P>>();
  readonly props = input.required<P>();
  private readonly injector = inject(Injector);
  private draw?: ReturnType<ISetup<P>>;
  readonly node = computed(() => {
    if (!this.draw) throw new Error('Missing text factory');
    const { props, ref, children } = this.draw(this.props());
    return {
      type: 'text',
      props: { ...props, ref },
      children: children.flatMap(textChildren),
    };
  });

  ngOnInit(): void {
    this.draw = runInInjectionContext(this.injector, this.setup());
  }
}

@Component({
  selector: 'factory-text',
  standalone: true,
  imports: [FactoryTextBody],
  template:
    '@for (make of [setup()]; track make) { <factory-text-body [setup]="make" [props]="props()" /> }',
})
export class FactoryText<P extends object> {
  readonly setup = input.required<ISetup<P>>();
  readonly props = input.required<P>();
}

export function textComponent<P extends object>(setup: ISetup<P>) {
  return { component: FactoryText, inputs: (props: P) => ({ setup, props }) };
}
