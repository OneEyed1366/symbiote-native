import { PortedChild } from '@symbiote-native/angular/port-runtime';
import { PortedElement } from '@symbiote-native/angular/port-runtime';
import { childElements } from '@symbiote-native/angular/port-runtime';
import { createState } from '@symbiote-native/angular/port-runtime';
import { runEffect } from '@symbiote-native/angular/port-runtime';
import {
  Component,
  NO_ERRORS_SCHEMA,
  TemplateRef,
  ViewChild,
  computed,
  contentChildren,
  input,
} from '@angular/core';
import type { Signal } from '@angular/core';
import { DescriptorOutlet, hostInstance } from '@symbiote-native/angular';
import {
  findNodeHandle,
  processColor,
  UIManager,
} from '@symbiote-native/angular';
import type { INativeSyntheticEvent as NativeSyntheticEvent } from '@symbiote-native/angular';
import { Commands as AndroidDialogPickerCommands } from './AndroidDialogPickerNativeComponent';
import { Commands as AndroidDropdownPickerCommands } from './AndroidDropdownPickerNativeComponent';
type ITextStyleProp = import('@symbiote-native/angular').IStyleProp<
  import('@symbiote-native/angular').ITextStyle
>;
const MODE_DROPDOWN = 'dropdown';
type IPickerAndroidProps = Readonly<{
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
  style?: ITextStyleProp | null | undefined;
  selectedValue?: number | string | null | undefined;
  enabled?: boolean | null | undefined;
  mode?: 'dialog' | 'dropdown' | null | undefined;
  onBlur?: (e: NativeSyntheticEvent<undefined>) => unknown;
  onFocus?: (e: NativeSyntheticEvent<undefined>) => unknown;
  onValueChange?:
    | ((
        itemValue: string | number | null | undefined,
        itemIndex: number,
      ) => unknown)
    | null
    | undefined;
  prompt?: string | null | undefined;
  testID?: string;
  dropdownIconColor?: string;
  numberOfLines?: number | null | undefined;
  accessibilityLabel?: ConstructorParameters<
    | typeof import('./AndroidDropdownPickerNativeComponent').default
    | typeof import('./AndroidDialogPickerNativeComponent').default
  >[0]['accessibilityLabel'];
  dropdownIconRippleColor?: import('@symbiote-native/engine').IColorValue;
}>;
export type IPickerRef = import('@symbiote-native/angular').IHostInstance;
function setupPickerAndroid(
  _inputs: Signal<Partial<IPickerAndroidProps>>,
  _registered: Signal<readonly PortedChild[]>,
) {
  const _bound = computed(() => {
    const {
      mode,
      selectedValue,
      onValueChange: _onValueChange,
      accessibilityLabel,
      enabled,
      onBlur,
      onFocus,
      prompt,
      style,
      dropdownIconColor,
      dropdownIconRippleColor,
      testID,
      numberOfLines,
    } = _inputs();
    return {
      mode,
      selectedValue,
      _onValueChange,
      accessibilityLabel,
      enabled,
      onBlur,
      onFocus,
      prompt,
      style,
      dropdownIconColor,
      dropdownIconRippleColor,
      testID,
      numberOfLines,
    };
  });
  const mode = computed(() => _bound().mode);
  const selectedValue = computed(() => _bound().selectedValue);
  const _onValueChange = computed(() => _bound()._onValueChange);
  const accessibilityLabel = computed(() => _bound().accessibilityLabel);
  const enabled = computed(() => _bound().enabled);
  const onBlur = computed(() => _bound().onBlur);
  const onFocus = computed(() => _bound().onFocus);
  const prompt = computed(() => _bound().prompt);
  const style = computed(() => _bound().style);
  const dropdownIconColor = computed(() => _bound().dropdownIconColor);
  const dropdownIconRippleColor = computed(
    () => _bound().dropdownIconRippleColor,
  );
  const testID = computed(() => _bound().testID);
  const numberOfLines = computed(() => _bound().numberOfLines);
  const FABRIC_ENABLED = !!Object(globalThis)?.nativeFabricUIManager;
  const [nativeSelectedIndex, setNativeSelectedIndex] = createState<{
    value:
      | Parameters<
          NonNullable<
            ConstructorParameters<
              | typeof import('./AndroidDropdownPickerNativeComponent').default
              | typeof import('./AndroidDialogPickerNativeComponent').default
            >[0]['onSelect']
          >
        >[0]['nativeEvent']['position']
      | null;
  }>({
    value: null,
  });
  const itemSelection = computed(() => {
    let selectedIndex = 0;
    const mappedItems = childElements<
      Record<string, unknown> & {
        color?: import('@symbiote-native/engine').IColorValue;
      } & {
        style?: import('@symbiote-native/engine').ITextStyle;
      }
    >(_registered()).map((child, index) => {
      if (child === null) {
        return null;
      }
      if (child?.props?.value === selectedValue()) {
        selectedIndex = index;
      }
      const { enabled: itemEnabled = true } = child.props || {};
      const {
        color,
        contentDescription,
        label,
        style: itemStyle = {},
      } = child.props || {};
      const processedColor = processColor(color);
      return {
        color: color == null ? null : processedColor,
        contentDescription,
        label: String(label),
        enabled: itemEnabled,
        style: {
          ...itemStyle,
          fontSize: itemStyle.fontSize ?? 0,
          color: itemStyle.color ? processColor(itemStyle.color) : null,
          backgroundColor: itemStyle.backgroundColor
            ? processColor(itemStyle.backgroundColor)
            : null,
        },
      };
    });
    return {
      items: mappedItems,
      selected: selectedIndex,
    };
  });
  const pickerRef: {
    current: import('@symbiote-native/angular').IHostInstance | null;
  } = {
    current: null,
  };
  runEffect(() => {
    const _nativeSelectedIndex = nativeSelectedIndex();
    const _selected = itemSelection().selected;
    let jsValue = 0;
    childElements(_registered()).map((child, index) => {
      if (child === null) {
        return null;
      }
      if (child?.props?.value === selectedValue()) {
        jsValue = index;
      }
    });
    const shouldUpdateNativePicker =
      _nativeSelectedIndex.value != null &&
      _nativeSelectedIndex.value !== jsValue;
    if (shouldUpdateNativePicker && pickerRef.current) {
      if (FABRIC_ENABLED) {
        if (mode() === MODE_DROPDOWN) {
          AndroidDropdownPickerCommands.setNativeSelected(
            pickerRef.current,
            _selected,
          );
        } else {
          AndroidDialogPickerCommands.setNativeSelected(
            pickerRef.current,
            _selected,
          );
        }
      } else {
        pickerRef.current.setNativeProps({
          selected: _selected,
        });
      }
    }
  }, [
    () => selectedValue(),
    () => nativeSelectedIndex(),
    () => _registered,
    () => FABRIC_ENABLED,
    () => mode(),
    () => itemSelection().selected,
  ]);
  const onSelect = ({
    nativeEvent,
  }: Parameters<
    NonNullable<
      ConstructorParameters<
        | typeof import('./AndroidDropdownPickerNativeComponent').default
        | typeof import('./AndroidDialogPickerNativeComponent').default
      >[0]['onSelect']
    >
  >[0]) => {
    const { position } = nativeEvent;
    const onValueChange = _onValueChange();
    if (onValueChange != null) {
      if (position >= 0) {
        const children = childElements<{
          value?: Parameters<
            NonNullable<IPickerAndroidProps['onValueChange']>
          >[0];
        }>(_registered()).filter(item => item != null);
        const value = children[position]?.props?.value;
        if (value !== undefined) {
          onValueChange(value, position);
        }
      } else {
        onValueChange(null, position);
      }
    }
    setNativeSelectedIndex({
      value: position,
    });
  };
  const Picker = computed(() =>
    mode() === MODE_DROPDOWN
      ? 'RNCAndroidDropdownPicker'
      : 'RNCAndroidDialogPicker',
  );
  const rootProps = computed(() => {
    const selection = itemSelection();
    return {
      accessibilityLabel: accessibilityLabel(),
      enabled: enabled(),
      items: selection.items,
      onBlur: onBlur(),
      onFocus: onFocus(),
      onSelect,
      prompt: prompt(),
      selected: selection.selected,
      style: style(),
      dropdownIconColor: processColor(dropdownIconColor()),
      dropdownIconRippleColor: processColor(dropdownIconRippleColor()),
      testID: testID(),
      numberOfLines: numberOfLines(),
    };
  });
  const dispatchPickerCommand = (command: 'blur' | 'focus') => {
    const currentMode = mode();
    const viewManagerConfig = UIManager.getViewManagerConfig(
      currentMode === MODE_DROPDOWN
        ? 'RNCAndroidDialogPicker'
        : 'RNCAndroidDropdownPicker',
    );
    if (!viewManagerConfig.Commands) return;
    if (FABRIC_ENABLED) {
      const commands =
        currentMode === MODE_DROPDOWN
          ? AndroidDropdownPickerCommands
          : AndroidDialogPickerCommands;
      commands[command](pickerRef.current);
      return;
    }
    UIManager.dispatchViewManagerCommand(
      findNodeHandle(pickerRef.current),
      viewManagerConfig.Commands[command],
      [],
    );
  };
  const handle = {
    blur: () => dispatchPickerCommand('blur'),
    focus: () => dispatchPickerCommand('focus'),
  };
  return {
    nativeProps: computed(() => ({
      type: Picker(),
      props: {
        ...rootProps(),
      },
      children: [],
    })),
    rootRef: computed(() => pickerRef),
    handle: handle,
  };
}
export
@Component({
  selector: 'PickerAndroid',
  standalone: true,
  imports: [DescriptorOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  providers: [
    {
      provide: PortedChild.reader,
      useValue: true,
    },
  ],
  template:
    '<symbiote-descriptor-outlet #root [node]="scope.nativeProps()"></symbiote-descriptor-outlet>',
})
class PickerAndroid extends PortedElement<
  IPickerAndroidProps,
  ReturnType<typeof setupPickerAndroid>
> {
  readonly selectedValue = input<IPickerAndroidProps['selectedValue']>();
  readonly enabled = input<IPickerAndroidProps['enabled']>();
  readonly mode = input<IPickerAndroidProps['mode']>();
  readonly onValueChange = input<IPickerAndroidProps['onValueChange']>();
  readonly prompt = input<IPickerAndroidProps['prompt']>();
  readonly dropdownIconColor =
    input<IPickerAndroidProps['dropdownIconColor']>();
  readonly numberOfLines = input<IPickerAndroidProps['numberOfLines']>();
  private readonly rootAttach = this.hostRef(node =>
    this.handOver(this.scope.rootRef(), node),
  );
  @ViewChild('root')
  rootOutlet?: DescriptorOutlet;
  rootSync(): void {
    this.rootAttach(hostInstance(this.rootOutlet?.rootNode) ?? null);
  }
  override ngAfterViewChecked(): void {
    super.ngAfterViewChecked();
    this.rootSync();
  }
  protected override readonly registered = contentChildren(PortedChild);
  blur(
    ...args: Parameters<ReturnType<typeof setupPickerAndroid>['handle']['blur']>
  ): ReturnType<ReturnType<typeof setupPickerAndroid>['handle']['blur']> {
    return this.scope.handle.blur(...args);
  }
  focus(
    ...args: Parameters<
      ReturnType<typeof setupPickerAndroid>['handle']['focus']
    >
  ): ReturnType<ReturnType<typeof setupPickerAndroid>['handle']['focus']> {
    return this.scope.handle.focus(...args);
  }
  protected readonly setup = setupPickerAndroid;
}
export default PickerAndroid;
