import { PortedElement } from '@symbiote-native/angular/port-runtime';
import { Component, NO_ERRORS_SCHEMA, computed } from '@angular/core';
import type { Signal } from '@angular/core';
import PickerIOSItem from './UnimplementedView';
function setupPickerIOS(_inputs: Signal<Partial<object>>) {
  return {
    nativeProps: computed(() => ({})),
  };
}
export
@Component({
  selector: 'PickerIOS',
  standalone: true,
  imports: [PickerIOSItem],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '<PickerIOSItem [forwardedProps]="scope.nativeProps()"></PickerIOSItem>',
})
class PickerIOS extends PortedElement<object, ReturnType<typeof setupPickerIOS>> {
  protected readonly setup = setupPickerIOS;
}
export { PickerIOSItem };
export default PickerIOS;
