import { PortedChild } from '@symbiote-native/angular/port-runtime';
import { PortedHeadless } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA, forwardRef } from '@angular/core';
import type { Signal } from '@angular/core';
import { type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
export interface FeSpotLightProps {
  x?: NumberProp;
  y?: NumberProp;
  z?: NumberProp;
  pointsAtX?: NumberProp;
  pointsAtY?: NumberProp;
  pointsAtZ?: NumberProp;
  specularExponent?: NumberProp;
  limitingConeAngle?: NumberProp;
}
function setupFeSpotLight(_inputs: Signal<Partial<FeSpotLightProps>>) {
  warnUnimplementedFilter();
  return {};
}
export
@Component({
  selector: 'FeSpotLight',
  standalone: true,
  imports: [],
  schemas: [NO_ERRORS_SCHEMA],
  providers: [
    {
      provide: PortedChild,
      useExisting: forwardRef(() => FeSpotLight),
    },
  ],
  template: '',
})
class FeSpotLight extends PortedHeadless<
  FeSpotLightProps,
  ReturnType<typeof setupFeSpotLight>
> {
  @Input()
  x?: FeSpotLightProps['x'] = undefined;
  @Input()
  y?: FeSpotLightProps['y'] = undefined;
  @Input()
  z?: FeSpotLightProps['z'] = undefined;
  @Input()
  pointsAtX?: FeSpotLightProps['pointsAtX'] = undefined;
  @Input()
  pointsAtY?: FeSpotLightProps['pointsAtY'] = undefined;
  @Input()
  pointsAtZ?: FeSpotLightProps['pointsAtZ'] = undefined;
  @Input()
  specularExponent?: FeSpotLightProps['specularExponent'] = undefined;
  @Input()
  limitingConeAngle?: FeSpotLightProps['limitingConeAngle'] = undefined;
  protected readonly setup = setupFeSpotLight;
}
export default FeSpotLight;
