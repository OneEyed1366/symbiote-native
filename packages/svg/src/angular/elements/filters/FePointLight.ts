import { PortedChild } from '@symbiote-native/angular/port-runtime';
import { PortedHeadless } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, forwardRef } from '@angular/core';
import type { Signal } from '@angular/core';
import { type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
export interface FePointLightProps {
  x?: NumberProp;
  y?: NumberProp;
  z?: NumberProp;
}
function setupFePointLight(_inputs: Signal<Partial<FePointLightProps>>) {
  warnUnimplementedFilter();
  return {};
}
export
@Component({
  selector: 'FePointLight',
  standalone: true,
  imports: [],
  schemas: [NO_ERRORS_SCHEMA],
  providers: [
    {
      provide: PortedChild,
      useExisting: forwardRef(() => FePointLight),
    },
  ],
  template: '',
})
class FePointLight extends PortedHeadless<
  FePointLightProps,
  ReturnType<typeof setupFePointLight>
> {
  @Input()
  x?: FePointLightProps['x'] = undefined;
  @Input()
  y?: FePointLightProps['y'] = undefined;
  @Input()
  z?: FePointLightProps['z'] = undefined;
  protected readonly setup = setupFePointLight;
}
export default FePointLight;
