import { PortedChild } from '@symbiote-native/angular/port-runtime';
import { PortedComponent } from '@symbiote-native/engine/port-runtime';
import { PortedHeadless } from '@symbiote-native/angular/port-runtime';
import {
  Component,
  Input,
  NO_ERRORS_SCHEMA,
  computed,
  forwardRef,
} from '@angular/core';
import type { Signal } from '@angular/core';
import type { IColorValue as ColorValue } from '@symbiote-native/angular';
import type { NumberProp } from '../../core/lib/extract/types';
export interface StopProps {
  stopColor?: ColorValue;
  stopOpacity?: NumberProp;
  offset?: NumberProp;
  parent?: PortedComponent;
}
function setupStop(_inputs: Signal<Partial<StopProps>>) {
  const _bound = computed(() => {
    const { parent } = _inputs();
    return {
      parent,
    };
  });
  const parent = computed(() => _bound().parent);
  const setNativeProps = () => {
    const _parent = parent();
    if (_parent) {
      _parent.forceUpdate();
    }
  };
  const handle: IStopHandle = {
    setNativeProps,
  };
  return {
    handle: handle,
  };
}
export
@Component({
  selector: 'Stop',
  standalone: true,
  imports: [],
  schemas: [NO_ERRORS_SCHEMA],
  providers: [
    {
      provide: PortedChild,
      useExisting: forwardRef(() => Stop),
    },
  ],
  template: '',
})
class Stop extends PortedHeadless<StopProps, ReturnType<typeof setupStop>> {
  @Input()
  stopColor?: StopProps['stopColor'] = undefined;
  @Input()
  stopOpacity?: StopProps['stopOpacity'] = undefined;
  @Input()
  offset?: StopProps['offset'] = undefined;
  @Input()
  parent?: StopProps['parent'] = undefined;
  setNativeProps(
    ...args: Parameters<
      ReturnType<typeof setupStop>['handle']['setNativeProps']
    >
  ): ReturnType<ReturnType<typeof setupStop>['handle']['setNativeProps']> {
    return this.scope.handle.setNativeProps(...args);
  }
  protected readonly setup = setupStop;
}
export default Stop;
export type IStopHandle = {
  setNativeProps: () => void;
};
