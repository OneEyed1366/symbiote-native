import { PortedElement } from './ported-element';
import { Component, NO_ERRORS_SCHEMA, computed } from '@angular/core';
import type { Signal } from '@angular/core';
import UnimplementedView from './UnimplementedView';
function setupPickerMacOS(_inputs: Signal<Partial<{}>>) {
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
  {},
  ReturnType<typeof setupPickerMacOS>
> {
  protected readonly setup = setupPickerMacOS;
}
export default PickerMacOS;
export { UnimplementedView };
