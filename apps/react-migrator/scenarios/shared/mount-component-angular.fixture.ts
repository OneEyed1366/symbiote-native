// Mounts an Angular component through an outlet whose inputs a scenario can change
import '@angular/compiler';
import { NgComponentOutlet } from '@angular/common';
import { Component, signal } from '@angular/core';
import type { Type } from '@angular/core';
import { mount, unmount } from '@symbiote-native/angular';
import type {
  IMountComponent,
  IMountedComponent,
} from './mounted-component.fixture';

type IProps = Record<string, unknown>;

const isComponent = (value: unknown): value is Type<unknown> =>
  typeof value === 'function';

let mounts = 0;

// What a scenario of every target imports as `mount-component-target.fixture`
export const mountComponentTarget: IMountComponent = (component, props) =>
  mountAngularComponent(9_995 + ++mounts, component, props);

export function mountAngularComponent(
  rootTag: number,
  component: unknown,
  props: IProps,
): IMountedComponent {
  if (!isComponent(component)) throw new Error('not an Angular component');
  const inputs = signal<IProps>(props);
  // A selector of its own, as two hosts with one selector get the same component id
  @Component({
    selector: `symbiote-component-scenario-${rootTag}`,
    standalone: true,
    imports: [NgComponentOutlet],
    template: '<ng-container *ngComponentOutlet="outlet; inputs: inputs()" />',
  })
  class ScenarioHost {
    readonly outlet = component;
    readonly inputs = inputs;
  }
  mount(rootTag, ScenarioHost);
  return {
    // The outlet resets an input the new object leaves out
    setProps: next => inputs.set(next),
    unmount: () => unmount(rootTag),
  };
}
