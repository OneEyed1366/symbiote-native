import { PortedElement } from '@symbiote-native/angular/port-runtime';
import { Component, NO_ERRORS_SCHEMA, computed } from '@angular/core';
import type { Signal } from '@angular/core';
import { SymbioteHostPropsDirective } from '@symbiote-native/angular';
import '../fabric/DefsNativeComponent';
function setupDefs(_inputs: Signal<Partial<object>>) {
  return {
    nativeProps: computed(() => ({})),
  };
}
export
@Component({
  selector: 'Defs',
  standalone: true,
  imports: [SymbioteHostPropsDirective],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '<RNSVGDefs [symbioteHostProps]="scope.nativeProps()"><ng-content /></RNSVGDefs>',
})
class Defs extends PortedElement<object, ReturnType<typeof setupDefs>> {
  protected readonly setup = setupDefs;
}
export default Defs;
