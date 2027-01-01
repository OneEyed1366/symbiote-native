import { PortedElement } from '@symbiote-native/angular/port-runtime';
import { Component, NO_ERRORS_SCHEMA, computed } from '@angular/core';
import type { Signal } from '@angular/core';
import {
  SYMBIOTE_ELEMENTS,
  SymbioteHostPropsDirective,
} from '@symbiote-native/angular';
import { StyleSheet } from '@symbiote-native/angular';
declare const __DEV__: boolean;
function setupUnimplementedView(_inputs: Signal<Partial<any>>) {
  const _bound = computed(() => {
    const { style } = _inputs();
    return {
      style,
    };
  });
  const style = computed(() => _bound().style);
  return {
    nativeProps: computed(() => ({
      style: [styles.unimplementedView, style()],
    })),
  };
}
export
@Component({
  selector: 'UnimplementedView',
  standalone: true,
  imports: [SymbioteHostPropsDirective, SYMBIOTE_ELEMENTS],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '<view [symbioteHostProps]="scope.nativeProps()"><ng-content /></view>',
})
class UnimplementedView extends PortedElement<
  any,
  ReturnType<typeof setupUnimplementedView>
> {
  protected readonly setup = setupUnimplementedView;
}
const styles = StyleSheet.create({
  unimplementedView: __DEV__
    ? {
        alignSelf: 'flex-start',
        borderColor: 'red',
        borderWidth: 1,
      }
    : {},
});
export default UnimplementedView;
