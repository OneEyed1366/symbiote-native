import { PortedChild } from '@symbiote-native/angular/port-runtime';
import { PortedHeadless } from '@symbiote-native/angular/port-runtime';
import { runEffect } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, forwardRef } from '@angular/core';
import type { Signal } from '@angular/core';
import { Platform } from '@symbiote-native/angular';
import type { BaseProps } from '../core/types';
function setupDateTimePicker(_inputs: Signal<Partial<BaseProps>>) {
  runEffect(() => {
    console.warn(`DateTimePicker is not supported on: ${Platform.OS}`);
  }, []);
  return {};
}
@Component({
  selector: 'DateTimePicker',
  standalone: true,
  imports: [],
  schemas: [NO_ERRORS_SCHEMA],
  providers: [
    {
      provide: PortedChild,
      useExisting: forwardRef(() => DateTimePicker),
    },
  ],
  template: '',
})
class DateTimePicker extends PortedHeadless<
  BaseProps,
  ReturnType<typeof setupDateTimePicker>
> {
  @Input({
    required: true,
  })
  value?: BaseProps['value'] = undefined;
  @Input()
  onChange?: BaseProps['onChange'] = undefined;
  @Input()
  onValueChange?: BaseProps['onValueChange'] = undefined;
  @Input()
  onDismiss?: BaseProps['onDismiss'] = undefined;
  @Input()
  onNeutralButtonPress?: BaseProps['onNeutralButtonPress'] = undefined;
  @Input()
  maximumDate?: BaseProps['maximumDate'] = undefined;
  @Input()
  minimumDate?: BaseProps['minimumDate'] = undefined;
  @Input()
  timeZoneName?: BaseProps['timeZoneName'] = undefined;
  protected readonly setup = setupDateTimePicker;
}
export default DateTimePicker;
