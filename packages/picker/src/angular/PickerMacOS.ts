import { PortedElement } from '@symbiote-native/angular/port-runtime';
import { Component, NO_ERRORS_SCHEMA, computed } from '@angular/core';
import type { Signal } from '@angular/core';
import UnimplementedView from './UnimplementedView';
function setupPickerMacOS(_inputs: Signal<Partial<object>>) {
  return {
    nativeProps: computed(() => ({})),
  };
}
export
@Component({
  selector: 'PickerMacOS',
  standalone: true,
  imports: [UnimplementedView],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '<UnimplementedView [forwardedProps]="scope.nativeProps()"></UnimplementedView>',
})
class PickerMacOS extends PortedElement<
  object,
  ReturnType<typeof setupPickerMacOS>
> {
  protected readonly setup = setupPickerMacOS;
}
export default PickerMacOS;
export { UnimplementedView };
