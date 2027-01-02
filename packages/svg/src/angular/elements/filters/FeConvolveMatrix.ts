import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import {
  type BooleanProp,
  type NumberArray,
  type NumberProp,
} from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
import { type EdgeMode } from './types';
export interface FeConvolveMatrixProps {
  in?: string;
  order?: NumberArray;
  kernelMatrix?: NumberArray;
  divisor?: NumberProp;
  bias?: NumberProp;
  targetX?: NumberProp;
  targetY?: NumberProp;
  edgeMode?: EdgeMode;
  kernelUnitLength?: NumberArray;
  preserveAlpha?: BooleanProp;
}
export class FeConvolveMatrixElement extends FilterPrimitive<FeConvolveMatrixProps> {
  static displayName = 'FeConvolveMatrix';
  static override defaultProps = {
    ...this.defaultPrimitiveProps,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
@Component({
  selector: 'FeConvolveMatrix',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeConvolveMatrix extends KeptComponent {
  @Input()
  in?: FeConvolveMatrixProps['in'] = undefined;
  @Input()
  order?: FeConvolveMatrixProps['order'] = undefined;
  @Input()
  kernelMatrix?: FeConvolveMatrixProps['kernelMatrix'] = undefined;
  @Input()
  divisor?: FeConvolveMatrixProps['divisor'] = undefined;
  @Input()
  bias?: FeConvolveMatrixProps['bias'] = undefined;
  @Input()
  targetX?: FeConvolveMatrixProps['targetX'] = undefined;
  @Input()
  targetY?: FeConvolveMatrixProps['targetY'] = undefined;
  @Input()
  edgeMode?: FeConvolveMatrixProps['edgeMode'] = undefined;
  @Input()
  kernelUnitLength?: FeConvolveMatrixProps['kernelUnitLength'] = undefined;
  @Input()
  preserveAlpha?: FeConvolveMatrixProps['preserveAlpha'] = undefined;
  static readonly Kept: KeptComponent['Kept'] = FeConvolveMatrixElement;
  override readonly Kept = FeConvolveMatrix.Kept;
}
export default FeConvolveMatrix;
