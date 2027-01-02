import { PortedChild } from '@symbiote-native/angular/port-runtime';
import { PortedElement } from '@symbiote-native/angular/port-runtime';
import { PortedHeadless } from '@symbiote-native/angular/port-runtime';
import { childElements } from '@symbiote-native/angular/port-runtime';
import { createState } from '@symbiote-native/angular/port-runtime';
import { runEffect } from '@symbiote-native/angular/port-runtime';
import {
  Component,
  ElementRef,
  Input,
  NO_ERRORS_SCHEMA,
  TemplateRef,
  ViewChild,
  computed,
  contentChildren,
  forwardRef,
} from '@angular/core';
import type { Signal } from '@angular/core';
import {
  SYMBIOTE_ELEMENTS,
  SymbioteHostPropsDirective,
  hostInstance,
} from '@symbiote-native/angular';
import { processColor, StyleSheet } from '@symbiote-native/angular';
import { Commands as iOSPickerCommands } from './RNCPickerNativeComponent';
import type { INativeSyntheticEvent as NativeSyntheticEvent } from '@symbiote-native/angular';
import type { IElementProps as _ViewProps } from '@symbiote-native/angular';
type ViewProps = Omit<
  _ViewProps,
  | 'onPress'
  | 'onPressIn'
  | 'onPressOut'
  | 'onPressMove'
  | 'onLongPress'
  | 'style'
  | 'styleProp'
> & {
  style?: import('@symbiote-native/angular').IStyleProp<
    import('@symbiote-native/angular').IViewStyle
  >;
};
import type { IColorValue as ColorValue } from '@symbiote-native/angular';
type ViewStyleProp = import('@symbiote-native/angular').IStyleProp<
  import('@symbiote-native/angular').IViewStyle
>;
type PickerIOSChangeEvent = NativeSyntheticEvent<
  Readonly<{
    newValue: number | string;
    newIndex: number;
  }>
>;
type Label = string | number;
type Props = Readonly<
  ViewProps & {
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
    itemStyle?: ViewStyleProp | null | undefined;
    numberOfLines?: number | null | undefined;
    onChange?: ((event: PickerIOSChangeEvent) => unknown) | null | undefined;
    onValueChange?:
      | ((itemValue: string | number, itemIndex: number) => unknown)
      | null
      | undefined;
    selectedValue?: number | string | null | undefined;
    selectionColor?: string | null | undefined;
    themeVariant?: string | null | undefined;
  }
>;
type ItemProps = Readonly<{
  label: Label | null | undefined;
  value?: number | string | null | undefined;
  color?: ColorValue | null | undefined;
  testID?: string | null | undefined;
}>;
type CallbackRef<T> = (arg0: T) => unknown;
type ObjectRef<T> = {
  current: T;
};
export type Ref<T> = CallbackRef<T> | ObjectRef<T>;
function setupPickerIOSItem(_inputs: Signal<Partial<ItemProps>>) {
  return {};
}
export
@Component({
  selector: 'PickerIOSItem',
  standalone: true,
  imports: [],
  schemas: [NO_ERRORS_SCHEMA],
  providers: [
    {
      provide: PortedChild,
      useExisting: forwardRef(() => PickerIOSItem),
    },
  ],
  template: '',
})
class PickerIOSItem extends PortedHeadless<
  ItemProps,
  ReturnType<typeof setupPickerIOSItem>
> {
  @Input({
    required: true,
  })
  label?: ItemProps['label'] = undefined;
  @Input()
  value?: ItemProps['value'] = undefined;
  @Input()
  color?: ItemProps['color'] = undefined;
  @Input()
  testID?: ItemProps['testID'] = undefined;
  protected readonly setup = setupPickerIOSItem;
}
function setupPickerIOSWithForwardedRef(
  _inputs2: Signal<
    Partial<
      Props & {
        mode?: unknown;
      }
    >
  >,
  _registered: Signal<readonly PortedChild[]>,
) {
  const _bound = computed(() => {
    const {
      selectedValue,
      selectionColor,
      themeVariant,
      testID,
      itemStyle,
      numberOfLines,
      onChange,
      onValueChange,
      style,
      accessibilityLabel,
      accessibilityHint,
    } = _inputs2();
    return {
      selectedValue,
      selectionColor,
      themeVariant,
      testID,
      itemStyle,
      numberOfLines,
      onChange,
      onValueChange,
      style,
      accessibilityLabel,
      accessibilityHint,
    };
  });
  const selectedValue = computed(() =>
    PortedElement.required(_bound().selectedValue, 'selectedValue'),
  );
  const selectionColor = computed(() =>
    PortedElement.required(_bound().selectionColor, 'selectionColor'),
  );
  const themeVariant = computed(() =>
    PortedElement.required(_bound().themeVariant, 'themeVariant'),
  );
  const testID = computed(() => _bound().testID);
  const itemStyle = computed(() => _bound().itemStyle);
  const numberOfLines = computed(() =>
    PortedElement.required(_bound().numberOfLines, 'numberOfLines'),
  );
  const onChange = computed(() => _bound().onChange);
  const onValueChange = computed(() => _bound().onValueChange);
  const style = computed(() => _bound().style);
  const accessibilityLabel = computed(() => _bound().accessibilityLabel);
  const accessibilityHint = computed(() => _bound().accessibilityHint);
  const nativePickerRef: {
    current: import('@symbiote-native/angular').IHostInstance | null;
  } = {
    current: null,
  };
  const [nativeSelectedIndex, setNativeSelectedIndex] = createState<{
    value: number | null | undefined;
  }>({
    value: null,
  });
  const _useMemo = computed(() => {
    const [items, selectedIndex] = (() => {
      let selectedIndex = 0;
      const items = childElements<
        Record<string, unknown> & {
          color?: import('@symbiote-native/engine').IColorValue;
        }
      >(_registered()).map((child, index) => {
        if (child === null) {
          return null;
        }
        if (child.props.value === selectedValue()) {
          selectedIndex = index;
        }
        return {
          value: child.props.value,
          label: child.props.label,
          textColor: processColor(child.props.color),
          testID: child.props.testID,
        };
      });
      return [items, selectedIndex];
    })();
    return {
      items: items,
      selectedIndex: selectedIndex,
    };
  });
  const parsedNumberOfLines = computed(() => {
    let parsedNumberOfLines = Math.round(numberOfLines() ?? 1);
    if (parsedNumberOfLines < 1) {
      parsedNumberOfLines = 1;
    }
    return parsedNumberOfLines;
  });
  runEffect(() => {
    const _nativeSelectedIndex = nativeSelectedIndex();
    let jsValue = 0;
    childElements(_registered()).forEach(function (child: any, index: number) {
      if (child.props.value === selectedValue()) {
        jsValue = index;
      }
    });
    const shouldUpdateNativePicker =
      _nativeSelectedIndex.value != null &&
      _nativeSelectedIndex.value !== jsValue;
    if (shouldUpdateNativePicker && nativePickerRef.current) {
      if (Object(globalThis)?.nativeFabricUIManager) {
        iOSPickerCommands.setNativeSelectedIndex(
          nativePickerRef.current,
          jsValue,
        );
      } else {
        nativePickerRef.current.setNativeProps({
          selectedIndex: jsValue,
        });
      }
    }
  }, [() => selectedValue(), () => nativeSelectedIndex(), () => _registered]);
  const _onChange = (event: any) => {
    onChange()?.(event);
    onValueChange()?.(event.nativeEvent.newValue, event.nativeEvent.newIndex);
    setNativeSelectedIndex({
      value: event.nativeEvent.newIndex,
    });
  };
  const handle = {
    measure: (
      ...args: Parameters<
        import('@symbiote-native/angular').IHostInstance['measure']
      >
    ) => nativePickerRef.current?.measure(...args),
    measureInWindow: (
      ...args: Parameters<
        import('@symbiote-native/angular').IHostInstance['measureInWindow']
      >
    ) => nativePickerRef.current?.measureInWindow(...args),
    measureLayout: (
      ...args: Parameters<
        import('@symbiote-native/angular').IHostInstance['measureLayout']
      >
    ) => nativePickerRef.current?.measureLayout(...args),
    setNativeProps: (
      ...args: Parameters<
        import('@symbiote-native/angular').IHostInstance['setNativeProps']
      >
    ) => nativePickerRef.current?.setNativeProps(...args),
    focus: (
      ...args: Parameters<
        import('@symbiote-native/angular').IHostInstance['focus']
      >
    ) => nativePickerRef.current?.focus(...args),
    blur: (
      ...args: Parameters<
        import('@symbiote-native/angular').IHostInstance['blur']
      >
    ) => nativePickerRef.current?.blur(...args),
  };
  return {
    nativeProps: computed(() => ({
      style: style(),
    })),
    drawn0Props: computed(() => {
      const _useMemo2 = _useMemo();
      return {
        themeVariant: themeVariant(),
        testID: testID(),
        accessibilityLabel: accessibilityLabel(),
        accessibilityHint: accessibilityHint(),
        style: [styles.pickerIOS, itemStyle()],
        items: _useMemo2.items,
        onChange: _onChange,
        numberOfLines: parsedNumberOfLines(),
        selectedIndex: _useMemo2.selectedIndex,
        selectionColor: processColor(selectionColor()),
      };
    }),
    drawn0Ref: computed(() => nativePickerRef),
    handle: handle,
  };
}
export
@Component({
  selector: 'PickerIOSWithForwardedRef',
  standalone: true,
  imports: [SymbioteHostPropsDirective, SYMBIOTE_ELEMENTS],
  schemas: [NO_ERRORS_SCHEMA],
  providers: [
    {
      provide: PortedChild.reader,
      useValue: true,
    },
  ],
  template:
    '<view [symbioteHostProps]="scope.nativeProps()"><RNCPicker #drawn0 [symbioteHostProps]="scope.drawn0Props()"></RNCPicker></view>',
})
class PickerIOSWithForwardedRef extends PortedElement<
  Props & {
    mode?: unknown;
  },
  ReturnType<typeof setupPickerIOSWithForwardedRef>
> {
  @Input()
  itemStyle?: (Props & {
    mode?: unknown;
  })['itemStyle'] = undefined;
  @Input({
    required: true,
  })
  numberOfLines?: (Props & {
    mode?: unknown;
  })['numberOfLines'] = undefined;
  @Input()
  onChange?: (Props & {
    mode?: unknown;
  })['onChange'] = undefined;
  @Input()
  onValueChange?: (Props & {
    mode?: unknown;
  })['onValueChange'] = undefined;
  @Input({
    required: true,
  })
  selectedValue?: (Props & {
    mode?: unknown;
  })['selectedValue'] = undefined;
  @Input({
    required: true,
  })
  selectionColor?: (Props & {
    mode?: unknown;
  })['selectionColor'] = undefined;
  @Input({
    required: true,
  })
  themeVariant?: (Props & {
    mode?: unknown;
  })['themeVariant'] = undefined;
  @Input()
  mode?: (Props & {
    mode?: unknown;
  })['mode'] = undefined;
  private readonly drawn0Attach = this.hostRef(node =>
    this.handOver(this.scope.drawn0Ref(), node),
  );
  @ViewChild('drawn0', {
    read: ElementRef,
  })
  set drawn0(ref: ElementRef<unknown> | undefined) {
    this.drawn0Attach(hostInstance(ref?.nativeElement) ?? null);
  }
  protected override readonly registered = contentChildren(PortedChild);
  measure(
    ...args: Parameters<
      ReturnType<typeof setupPickerIOSWithForwardedRef>['handle']['measure']
    >
  ): ReturnType<
    ReturnType<typeof setupPickerIOSWithForwardedRef>['handle']['measure']
  > {
    return this.scope.handle.measure(...args);
  }
  measureInWindow(
    ...args: Parameters<
      ReturnType<
        typeof setupPickerIOSWithForwardedRef
      >['handle']['measureInWindow']
    >
  ): ReturnType<
    ReturnType<
      typeof setupPickerIOSWithForwardedRef
    >['handle']['measureInWindow']
  > {
    return this.scope.handle.measureInWindow(...args);
  }
  measureLayout(
    ...args: Parameters<
      ReturnType<
        typeof setupPickerIOSWithForwardedRef
      >['handle']['measureLayout']
    >
  ): ReturnType<
    ReturnType<typeof setupPickerIOSWithForwardedRef>['handle']['measureLayout']
  > {
    return this.scope.handle.measureLayout(...args);
  }
  setNativeProps(
    ...args: Parameters<
      ReturnType<
        typeof setupPickerIOSWithForwardedRef
      >['handle']['setNativeProps']
    >
  ): ReturnType<
    ReturnType<
      typeof setupPickerIOSWithForwardedRef
    >['handle']['setNativeProps']
  > {
    return this.scope.handle.setNativeProps(...args);
  }
  focus(
    ...args: Parameters<
      ReturnType<typeof setupPickerIOSWithForwardedRef>['handle']['focus']
    >
  ): ReturnType<
    ReturnType<typeof setupPickerIOSWithForwardedRef>['handle']['focus']
  > {
    return this.scope.handle.focus(...args);
  }
  blur(
    ...args: Parameters<
      ReturnType<typeof setupPickerIOSWithForwardedRef>['handle']['blur']
    >
  ): ReturnType<
    ReturnType<typeof setupPickerIOSWithForwardedRef>['handle']['blur']
  > {
    return this.scope.handle.blur(...args);
  }
  protected readonly setup = setupPickerIOSWithForwardedRef;
}
const styles = StyleSheet.create({
  pickerIOS: {
    height: 216,
  },
});
export default PickerIOSWithForwardedRef;
