import '@angular/compiler';
import { NgTemplateOutlet } from '@angular/common';
import {
  Component,
  ContentChild,
  Injector,
  TemplateRef,
  InjectionToken,
  inject,
  signal,
  type Signal,
} from '@angular/core';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it } from 'vitest';

it('creates and destroys a projected template with the provider injector', async () => {
  const active = signal(false);
  const value = signal('first');
  const token = new InjectionToken<Signal<string>>('template context');
  const lifecycle: string[] = [];
  const values: Signal<string>[] = [];
  @Component({
    selector: 'kept-template-child',
    standalone: true,
    template: '',
  })
  class Child {
    constructor() {
      lifecycle.push('created');
      values.push(inject(token));
    }
    ngOnDestroy() {
      lifecycle.push('destroyed');
    }
  }
  @Component({
    selector: 'kept-template-parent',
    standalone: true,
    imports: [NgTemplateOutlet],
    providers: [{ provide: token, useValue: value }],
    template:
      '@if (active()) { <ng-container [ngTemplateOutlet]="content" [ngTemplateOutletInjector]="injector" /> }',
  })
  class Parent {
    readonly active = active;
    readonly injector = inject(Injector);
    @ContentChild(TemplateRef) content?: TemplateRef<unknown>;
  }
  @Component({
    selector: 'kept-template-host',
    standalone: true,
    imports: [Parent, Child],
    template:
      '<kept-template-parent><ng-template><kept-template-child /></ng-template></kept-template-parent>',
  })
  class Host {}
  registerComposedComponent('kept-template-host');
  installRecordingFabric();
  const root = 91_653;
  mount(root, Host);
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    expect([...lifecycle]).toEqual([]);
    active.set(true);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect([...lifecycle]).toEqual(['created']);
    expect(values[0]()).toBe('first');
    value.set('second');
    expect(values[0]()).toBe('second');
    active.set(false);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect([...lifecycle]).toEqual(['created', 'destroyed']);
  } finally {
    unmount(root);
  }
});
it('keeps projected children alive while conditional ng-content is hidden', async () => {
  const active = signal(false);
  const lifecycle: string[] = [];
  @Component({
    selector: 'kept-projection-child',
    standalone: true,
    template: '',
  })
  class Child {
    constructor() {
      lifecycle.push('created');
    }
    ngOnDestroy() {
      lifecycle.push('destroyed');
    }
  }
  @Component({
    selector: 'kept-projection-parent',
    standalone: true,
    template: '@if (active()) { <ng-content /> }',
  })
  class Parent {
    readonly active = active;
  }
  @Component({
    selector: 'kept-projection-host',
    standalone: true,
    imports: [Parent, Child],
    template:
      '<kept-projection-parent><kept-projection-child /></kept-projection-parent>',
  })
  class Host {}
  registerComposedComponent('kept-projection-host');
  installRecordingFabric();
  const root = 91_652;
  mount(root, Host);
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    expect([...lifecycle]).toEqual(['created']);
    active.set(true);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect([...lifecycle]).toEqual(['created']);
    active.set(false);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect([...lifecycle]).toEqual(['created']);
  } finally {
    unmount(root);
  }
  expect([...lifecycle]).toEqual(['created', 'destroyed']);
});
it('lets projected descendants read and react to a component provider', async () => {
  const token = new InjectionToken<Signal<string>>('kept context');
  const current = signal('initial');
  const observed: (Signal<string> | null)[] = [];
  @Component({ selector: 'kept-di-child', standalone: true, template: '' })
  class Child {
    readonly value = inject(token, { optional: true, skipSelf: true });
    constructor() {
      observed.push(this.value);
    }
  }
  @Component({
    selector: 'kept-di-provider',
    standalone: true,
    providers: [{ provide: token, useValue: current }],
    template: '<ng-content />',
  })
  class Parent {}
  @Component({
    selector: 'kept-di-host',
    standalone: true,
    imports: [Parent, Child],
    template: '<kept-di-provider><kept-di-child /></kept-di-provider>',
  })
  class Host {}
  registerComposedComponent('kept-di-host');
  installRecordingFabric();
  const root = 91_651;
  mount(root, Host);
  try {
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(observed).toHaveLength(1);
    expect(observed[0]?.()).toBe('initial');
    current.set('updated');
    expect(observed[0]?.()).toBe('updated');
  } finally {
    unmount(root);
  }
});
