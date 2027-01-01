import { KeptComponent } from '@symbiote-native/angular/port-runtime';
import { Component, Input, NO_ERRORS_SCHEMA } from '@angular/core';
import { DescriptorOutlet } from '@symbiote-native/angular';
import { type NumberArray, type NumberProp } from '../../../core/lib/extract/types';
import { warnUnimplementedFilter } from '../../../core/lib/util';
import FilterPrimitive from './FilterPrimitive';
type FunctionChannel = 'R' | 'G' | 'B' | 'A' | 'UNKNOWN';
type FunctionType = 'identity' | 'table' | 'discrete' | 'linear' | 'gamma';
export type FeComponentTransferFunctionProps = {
  type: FunctionType;
  tableValues?: NumberArray;
  slope?: NumberProp;
  intercept?: NumberProp;
  amplitude?: NumberProp;
  exponent?: NumberProp;
  offset?: NumberProp;
};
export class FeComponentTransferFunctionElement extends FilterPrimitive<FeComponentTransferFunctionProps> {
  channel: FunctionChannel = 'UNKNOWN';
  static override defaultProps: ConstructorParameters<
    typeof FeComponentTransferFunctionElement
  >[0] = {
    type: 'identity',
    tableValues: [],
    slope: 1,
    intercept: 0,
    amplitude: 1,
    exponent: 1,
    offset: 0,
  };
  render() {
    warnUnimplementedFilter();
    return null;
  }
}
@Component({
  selector: 'FeComponentTransferFunction',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeComponentTransferFunction extends KeptComponent {
  @Input()
  type?: FeComponentTransferFunctionProps['type'] = undefined;
  @Input()
  tableValues?: FeComponentTransferFunctionProps['tableValues'] = undefined;
  @Input()
  slope?: FeComponentTransferFunctionProps['slope'] = undefined;
  @Input()
  intercept?: FeComponentTransferFunctionProps['intercept'] = undefined;
  @Input()
  amplitude?: FeComponentTransferFunctionProps['amplitude'] = undefined;
  @Input()
  exponent?: FeComponentTransferFunctionProps['exponent'] = undefined;
  @Input()
  offset?: FeComponentTransferFunctionProps['offset'] = undefined;
  static readonly Kept: KeptComponent['Kept'] =
    FeComponentTransferFunctionElement;
  override readonly Kept = FeComponentTransferFunction.Kept;
}
export default FeComponentTransferFunction;
export type FeFuncRProps = FeComponentTransferFunctionProps;
export class FeFuncRElement extends FeComponentTransferFunctionElement {
  static displayName = 'FeFuncR';
  override channel: FunctionChannel = 'R';
}
export
@Component({
  selector: 'FeFuncR',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeFuncR extends FeComponentTransferFunction {
  static override readonly Kept: KeptComponent['Kept'] = FeFuncRElement;
  override readonly Kept = FeFuncR.Kept;
}
export type FeFuncGProps = FeComponentTransferFunctionProps;
export class FeFuncGElement extends FeComponentTransferFunctionElement {
  static displayName = 'FeFuncG';
  override channel: FunctionChannel = 'G';
}
export
@Component({
  selector: 'FeFuncG',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeFuncG extends FeComponentTransferFunction {
  static override readonly Kept: KeptComponent['Kept'] = FeFuncGElement;
  override readonly Kept = FeFuncG.Kept;
}
export type FeFuncBProps = FeComponentTransferFunctionProps;
export class FeFuncBElement extends FeComponentTransferFunctionElement {
  static displayName = 'FeFuncB';
  override channel: FunctionChannel = 'B';
}
export
@Component({
  selector: 'FeFuncB',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeFuncB extends FeComponentTransferFunction {
  static override readonly Kept: KeptComponent['Kept'] = FeFuncBElement;
  override readonly Kept = FeFuncB.Kept;
}
export type FeFuncAProps = FeComponentTransferFunctionProps;
export class FeFuncAElement extends FeComponentTransferFunctionElement {
  static displayName = 'FeFuncA';
  override channel: FunctionChannel = 'A';
}
export
@Component({
  selector: 'FeFuncA',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }',
})
class FeFuncA extends FeComponentTransferFunction {
  static override readonly Kept: KeptComponent['Kept'] = FeFuncAElement;
  override readonly Kept = FeFuncA.Kept;
}
