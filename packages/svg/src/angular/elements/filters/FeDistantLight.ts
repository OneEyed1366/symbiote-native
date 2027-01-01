import { PortedChild } from '@symbiote-native/angular/port-runtime';
import { PortedHeadless } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, forwardRef } from '@angular/core';
import type { Signal } from '@angular/core';
import { type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
export interface FeDistantLightProps {
  azimuth?: NumberProp;
  elevation?: NumberProp;
}
function setupFeDistantLight(_inputs: Signal<Partial<FeDistantLightProps>>) {
  warnUnimplementedFilter();
  return {};
}
export
@Component({
  selector: 'FeDistantLight',
  standalone: true,
  imports: [],
  schemas: [NO_ERRORS_SCHEMA],
  providers: [
    {
      provide: PortedChild,
      useExisting: forwardRef(() => FeDistantLight),
    },
  ],
  template: '',
})
class FeDistantLight extends PortedHeadless<
  FeDistantLightProps,
  ReturnType<typeof setupFeDistantLight>
> {
  @Input()
  azimuth?: FeDistantLightProps['azimuth'] = undefined;
  @Input()
  elevation?: FeDistantLightProps['elevation'] = undefined;
  protected readonly setup = setupFeDistantLight;
}
export default FeDistantLight;
