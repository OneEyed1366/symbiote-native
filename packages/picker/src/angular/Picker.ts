import { PortedChild } from '@symbiote-native/angular/port-runtime';
import { PortedElement } from '@symbiote-native/angular/port-runtime';
import { PortedHeadless } from '@symbiote-native/angular/port-runtime';
import {
  Component,
  Input,
  NO_ERRORS_SCHEMA,
  TemplateRef,
  ViewChild,
  computed,
  forwardRef,
} from '@angular/core';
import type { Signal } from '@angular/core';
import { Platform } from '@symbiote-native/angular';
import PickerAndroid from './PickerAndroid';
import PickerIOS from './PickerIOS';
import PickerWindows from './PickerWindows';
import PickerMacOS from './PickerMacOS';
type TextStyleProp = import('@symbiote-native/angular').IStyleProp<
  import('@symbiote-native/angular').ITextStyle
>;
import type { IColorValue as ColorValue } from '@symbiote-native/angular';
export const MODE_DIALOG = 'dialog';
export const MODE_DROPDOWN = 'dropdown';
type PickerItemProps = Readonly<{
  label: string;
  value?: number | string | null | undefined;
  color?: ColorValue;
  testID?: string;
}>;
function setupPickerItem(_inputs: Signal<Partial<PickerItemProps>>) {
  PortedChild.requireReader();
  return {};
}
export
@Component({
  selector: 'PickerItem',
  standalone: true,
  imports: [],
  schemas: [NO_ERRORS_SCHEMA],
  providers: [
    {
      provide: PortedChild,
      useExisting: forwardRef(() => PickerItem),
    },
  ],
  template: '',
})
class PickerItem extends PortedHeadless<
  PickerItemProps,
  ReturnType<typeof setupPickerItem>
> {
  @Input({
    required: true,
  })
  label?: PickerItemProps['label'] = undefined;
  @Input()
  value?: PickerItemProps['value'] = undefined;
  @Input()
  color?: PickerItemProps['color'] = undefined;
  @Input()
  testID?: PickerItemProps['testID'] = undefined;
  protected readonly setup = setupPickerItem;
}
type PickerProps = Readonly<{
  children?:
    | TemplateRef<unknown>
    | {
        type: string | object;
        props: object;
        children?: unknown;
      }
    | (
        | TemplateRef<unknown>
        | {
            type: string | object;
            props: object;
            children?: unknown;
          }
      )[]
    | undefined;
  style?: TextStyleProp | null | undefined;
  selectedValue?: number | string | null | undefined;
  onValueChange?:
    | ((itemValue: string | number, itemIndex: number) => unknown)
    | null
    | undefined;
  enabled?: boolean | null | undefined;
  mode?: 'dialog' | 'dropdown' | null | undefined;
  itemStyle?: TextStyleProp | null | undefined;
  prompt?: string | null | undefined;
  placeholder?: string | null | undefined;
  testID?: string | null | undefined;
  numberOfLines?: number | null | undefined;
  accessibilityLabel?: string | null | undefined;
}>;
function setupPicker(_inputs2: Signal<Partial<PickerProps>>) {
  const _bound = computed(() => {
    const { mode = MODE_DIALOG, ...props } = _inputs2();
    return {
      mode,
      props,
    };
  });
  const mode = computed(() => _bound().mode);
  const props = computed(() => _bound().props);
  const pickerRef: {
    current: unknown | null;
  } = {
    current: null,
  };
  const blur = () => {
    _invokePlatformRef(pickerRef.current, 'blur');
  };
  const focus = () => {
    _invokePlatformRef(pickerRef.current, 'focus');
  };
  const handle: IPickerHandle = {
    blur,
    focus,
  };
  return {
    drawn0Props: computed(() => ({
      ...props(),
      mode: mode(),
    })),
    drawn0Shown: computed(() => Platform.OS === 'ios'),
    drawn1Props: computed(() => ({
      ...props(),
      mode: mode(),
    })),
    drawn1Shown: computed(
      () => !(Platform.OS === 'ios') && Platform.OS === 'macos',
    ),
    drawn2Props: computed(() => ({
      ...props(),
      mode: mode(),
    })),
    drawn2Shown: computed(
      () =>
        !(Platform.OS === 'ios') &&
        !(Platform.OS === 'macos') &&
        Platform.OS === 'android',
    ),
    drawn2Ref: computed(() => pickerRef),
    drawn3Props: computed(() => ({
      ...props(),
      mode: mode(),
    })),
    drawn3Shown: computed(
      () =>
        !(Platform.OS === 'ios') &&
        !(Platform.OS === 'macos') &&
        !(Platform.OS === 'android') &&
        Platform.OS === 'windows',
    ),
    handle: handle,
  };
}
export
@Component({
  selector: 'Picker',
  standalone: true,
  imports: [PickerIOS, PickerMacOS, PickerAndroid, PickerWindows],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '@if (scope.drawn0Shown()) { <PickerIOS [forwardedProps]="scope.drawn0Props()"><ng-content /></PickerIOS> }@if (scope.drawn1Shown()) { <PickerMacOS [forwardedProps]="scope.drawn1Props()"><ng-content /></PickerMacOS> }@if (scope.drawn2Shown()) { <PickerAndroid #drawn2 [forwardedProps]="scope.drawn2Props()"><ng-content /></PickerAndroid> }@if (scope.drawn3Shown()) { <PickerWindows [forwardedProps]="scope.drawn3Props()"><ng-content /></PickerWindows> }',
})
class Picker extends PortedElement<
  PickerProps,
  ReturnType<typeof setupPicker>
> {
  @Input()
  selectedValue?: PickerProps['selectedValue'] = undefined;
  @Input()
  onValueChange?: PickerProps['onValueChange'] = undefined;
  @Input()
  enabled?: PickerProps['enabled'] = undefined;
  @Input()
  mode?: PickerProps['mode'] = undefined;
  @Input()
  itemStyle?: PickerProps['itemStyle'] = undefined;
  @Input()
  prompt?: PickerProps['prompt'] = undefined;
  @Input()
  placeholder?: PickerProps['placeholder'] = undefined;
  @Input()
  numberOfLines?: PickerProps['numberOfLines'] = undefined;
  private drawn2Node: unknown = null;
  @ViewChild('drawn2')
  set drawn2(ref: PickerAndroid | undefined) {
    const node = ref ?? null;
    if (node === this.drawn2Node) return;
    this.drawn2Node = node;
    if (node !== null) this.handOver(this.scope.drawn2Ref(), node);
  }
  blur(
    ...args: Parameters<ReturnType<typeof setupPicker>['handle']['blur']>
  ): ReturnType<ReturnType<typeof setupPicker>['handle']['blur']> {
    return this.scope.handle.blur(...args);
  }
  focus(
    ...args: Parameters<ReturnType<typeof setupPicker>['handle']['focus']>
  ): ReturnType<ReturnType<typeof setupPicker>['handle']['focus']> {
    return this.scope.handle.focus(...args);
  }
  protected readonly setup = setupPicker;
}
export default Picker;
function _invokePlatformRef(node: unknown, key: string) {
  if (node == null) return;
  if (typeof node !== 'object' && typeof node !== 'function')
    throw new TypeError(key);
  const method: unknown = Reflect.get(node, key);
  if (typeof method !== 'function') throw new TypeError(key);
  Reflect.apply(method, node, []);
}
export type IPickerHandle = {
  blur: () => void;
  focus: () => void;
};
