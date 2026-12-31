// Runs an inject function in a bare component's constructor; a signal it hands back is called
import '@angular/compiler';
import { Component } from '@angular/core';
import { mount, unmount } from '@symbiote-native/angular';
import type { IMountedHook, IMountHook } from './mounted-hook.fixture';

// What a scenario of every target imports as `mount-target.fixture`
export const mountTarget: IMountHook = hook => mountAngularHook(9_967, hook);

let hosts = 0;

export function mountAngularHook(
  rootTag: number,
  hook: () => unknown,
): IMountedHook {
  let held: unknown;
  hosts += 1;
  // A selector of its own, as two hosts with one selector get the same component id
  @Component({
    selector: `symbiote-hook-scenario-${hosts}`,
    standalone: true,
    template: '',
  })
  class ScenarioHost {
    constructor() {
      held = hook();
    }
  }
  mount(rootTag, ScenarioHost);
  const read = (): unknown => (typeof held === 'function' ? held() : undefined);
  return { first: read(), read, unmount: () => unmount(rootTag) };
}
