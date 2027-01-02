import { PortedElement } from '@symbiote-native/angular/port-runtime';
import { createContextBridge } from '@symbiote-native/angular/port-runtime';
import { createState } from '@symbiote-native/angular/port-runtime';
import {
  Component,
  ContentChild,
  Input,
  NO_ERRORS_SCHEMA,
  TemplateRef,
  ViewChild,
  computed,
  forwardRef,
  inject,
} from '@angular/core';
import type { Signal, Type } from '@angular/core';
import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import { SymbioteHostPropsDirective } from '@symbiote-native/angular';
import { Dimensions, StyleSheet } from '@symbiote-native/angular';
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
import type { NativeProps as _NativeSafeAreaProviderProps } from './specs/SafeAreaProviderSpec';
import './NativeSafeAreaProvider';
import type {
  CornerAdaptation,
  CornerAdaptedInsets,
  EdgeInsets,
  InsetChangedEvent,
  Metrics,
  Rect,
} from './SafeArea.types';
export const SafeAreaInsetsContext = createContextBridge<EdgeInsets | null>(
  'SafeAreaInsetsContext',
  null,
);
export const SafeAreaFrameContext = createContextBridge<Rect | null>(
  'SafeAreaFrameContext',
  null,
);
export const SafeAreaCornerAdaptedInsetsContext =
  createContextBridge<CornerAdaptedInsets | null>(
    'SafeAreaCornerAdaptedInsetsContext',
    null,
  );
export interface SafeAreaProviderProps extends ViewProps {
  initialMetrics?: Metrics | null;
  initialSafeAreaInsets?: EdgeInsets | null;
}
function setupSafeAreaProvider(
  _inputs: Signal<Partial<SafeAreaProviderProps>>,
) {
  const _bound = computed(() => {
    const { initialMetrics, initialSafeAreaInsets, style, ...others } =
      _inputs();
    return {
      initialMetrics,
      initialSafeAreaInsets,
      style,
      others,
    };
  });
  const initialMetrics = computed(() => _bound().initialMetrics);
  const initialSafeAreaInsets = computed(() => _bound().initialSafeAreaInsets);
  const style = computed(() => _bound().style);
  const others = computed(() => _bound().others);
  const parentInsets = injectParentSafeAreaInsets();
  const parentFrame = injectParentSafeAreaFrame();
  const parentCornerInsets = SafeAreaCornerAdaptedInsetsContext.read();
  const [insets, setInsets] = createState<EdgeInsets | null>(
    initialMetrics()?.insets ??
      initialSafeAreaInsets() ??
      parentInsets() ??
      null,
  );
  const _initialMetrics = initialMetrics();
  const _initialSafeAreaInsets = initialSafeAreaInsets();
  const [cornerInsets, setCornerInsets] =
    createState<CornerAdaptedInsets | null>(
      _initialMetrics
        ? {
            vertical:
              _initialMetrics.verticalCornerAdaptedInsets ??
              _initialMetrics.insets,
            horizontal:
              _initialMetrics.horizontalCornerAdaptedInsets ??
              _initialMetrics.insets,
          }
        : _initialSafeAreaInsets
          ? {
              vertical: _initialSafeAreaInsets,
              horizontal: _initialSafeAreaInsets,
            }
          : parentCornerInsets(),
    );
  const [frame, setFrame] = createState<Rect>(
    initialMetrics()?.frame ??
      parentFrame() ?? {
        x: 0,
        y: 0,
        width: Dimensions.get('window').width,
        height: Dimensions.get('window').height,
      },
  );
  const onInsetsChange = (event: InsetChangedEvent) => {
    const {
      nativeEvent: {
        frame: nextFrame,
        insets: nextInsets,
        verticalCornerAdaptedInsets: nextVerticalInsets = nextInsets,
        horizontalCornerAdaptedInsets: nextHorizontalInsets = nextInsets,
      },
    } = event;
    setFrame(curFrame => {
      if (
        nextFrame &&
        (nextFrame.height !== curFrame.height ||
          nextFrame.width !== curFrame.width ||
          nextFrame.x !== curFrame.x ||
          nextFrame.y !== curFrame.y)
      ) {
        return nextFrame;
      } else {
        return curFrame;
      }
    });
    setInsets(curInsets => pickInsets(curInsets, nextInsets));
    setCornerInsets(curInsets => {
      const vertical = pickInsets(
        curInsets?.vertical ?? null,
        nextVerticalInsets,
      );
      const horizontal = pickInsets(
        curInsets?.horizontal ?? null,
        nextHorizontalInsets,
      );
      if (
        curInsets &&
        vertical === curInsets.vertical &&
        horizontal === curInsets.horizontal
      ) {
        return curInsets;
      }
      return {
        vertical,
        horizontal,
      };
    });
  };
  const cornerInsetsValue = computed(() => {
    const _insets = insets();
    return (
      cornerInsets() ??
      (_insets != null
        ? {
            vertical: _insets,
            horizontal: _insets,
          }
        : null)
    );
  });
  return {
    nativeProps: computed(() => ({
      style: [styles.fill, style()],
      onInsetsChange: onInsetsChange,
      ...others(),
    })),
    isShown: computed(() => insets() != null),
    providedSafeAreaFrameContext: computed(() => frame()),
    providedSafeAreaInsetsContext: computed(() => insets()),
    providedSafeAreaCornerAdaptedInsetsContext: computed(() =>
      cornerInsetsValue(),
    ),
  };
}
export
@Component({
  selector: 'SafeAreaProvider',
  standalone: true,
  imports: [SymbioteHostPropsDirective, NgTemplateOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  providers: [
    SafeAreaFrameContext.provide(() => {
      const self = inject(forwardRef(() => SafeAreaProvider));
      return computed(() => self.scope.providedSafeAreaFrameContext());
    }),
    SafeAreaInsetsContext.provide(() => {
      const self = inject(forwardRef(() => SafeAreaProvider));
      return computed(() => self.scope.providedSafeAreaInsetsContext());
    }),
    SafeAreaCornerAdaptedInsetsContext.provide(() => {
      const self = inject(forwardRef(() => SafeAreaProvider));
      return computed(() =>
        self.scope.providedSafeAreaCornerAdaptedInsetsContext(),
      );
    }),
  ],
  template:
    '<RNCSafeAreaProvider [symbioteHostProps]="scope.nativeProps()">@if (scope.isShown()) { <ng-container [ngTemplateOutlet]="content ?? null" /> }</RNCSafeAreaProvider>',
})
class SafeAreaProvider extends PortedElement<
  SafeAreaProviderProps,
  ReturnType<typeof setupSafeAreaProvider>
> {
  @Input()
  initialMetrics?: SafeAreaProviderProps['initialMetrics'] = undefined;
  @Input()
  initialSafeAreaInsets?: SafeAreaProviderProps['initialSafeAreaInsets'] =
    undefined;
  @ContentChild(TemplateRef)
  content?: TemplateRef<unknown>;
  protected readonly setup = setupSafeAreaProvider;
}
export interface SafeAreaListenerProps extends ViewProps {
  onChange: (data: { insets: EdgeInsets; frame: Rect }) => void;
}
function setupSafeAreaListener(
  _inputs2: Signal<Partial<SafeAreaListenerProps>>,
) {
  const _bound2 = computed(() => {
    const { onChange, style, ...others } = _inputs2();
    return {
      onChange,
      style,
      others,
    };
  });
  const onChange = computed(() =>
    PortedElement.required(_bound2().onChange, 'onChange'),
  );
  const style = computed(() => _bound2().style);
  const others = computed(() => _bound2().others);
  return {
    nativeProps: computed(() => ({
      ...others(),
      style: [styles.fill, style()],
      onInsetsChange: (
        e: Parameters<
          NonNullable<_NativeSafeAreaProviderProps['onInsetsChange']>
        >[0],
      ) => {
        onChange()({
          insets: e.nativeEvent.insets,
          frame: e.nativeEvent.frame,
        });
      },
    })),
  };
}
export
@Component({
  selector: 'SafeAreaListener',
  standalone: true,
  imports: [SymbioteHostPropsDirective],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '<RNCSafeAreaProvider [symbioteHostProps]="scope.nativeProps()"><ng-content /></RNCSafeAreaProvider>',
})
class SafeAreaListener extends PortedElement<
  SafeAreaListenerProps,
  ReturnType<typeof setupSafeAreaListener>
> {
  @Input({
    required: true,
  })
  onChange?: SafeAreaListenerProps['onChange'] = undefined;
  protected readonly setup = setupSafeAreaListener;
}
function pickInsets(
  curInsets: EdgeInsets | null,
  nextInsets: EdgeInsets,
): EdgeInsets {
  if (
    !curInsets ||
    nextInsets.bottom !== curInsets.bottom ||
    nextInsets.left !== curInsets.left ||
    nextInsets.right !== curInsets.right ||
    nextInsets.top !== curInsets.top
  ) {
    return nextInsets;
  } else {
    return curInsets;
  }
}
const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});
function injectParentSafeAreaInsets(): Signal<EdgeInsets | null> {
  const _SafeAreaInsetsContext = SafeAreaInsetsContext.read();
  return computed((): EdgeInsets | null => _SafeAreaInsetsContext());
}
function injectParentSafeAreaFrame(): Signal<Rect | null> {
  const _SafeAreaFrameContext = SafeAreaFrameContext.read();
  return computed((): Rect | null => _SafeAreaFrameContext());
}
const NO_INSETS_ERROR =
  'No safe area value available. Make sure you are rendering `<SafeAreaProvider>` at the top of your app.';
export interface UseSafeAreaInsetsOptions {
  cornerAdaptation?: CornerAdaptation;
}
export function injectSafeAreaInsets(
  options?: UseSafeAreaInsetsOptions,
): Signal<EdgeInsets> {
  const _SafeAreaInsetsContext2 = SafeAreaInsetsContext.read();
  const _SafeAreaCornerAdaptedInsetsContext =
    SafeAreaCornerAdaptedInsetsContext.read();
  return computed((): EdgeInsets => {
    const cornerAdaptation = options?.cornerAdaptation;
    const regularInsets = _SafeAreaInsetsContext2();
    const cornerInsets = (
      cornerAdaptation
        ? _SafeAreaCornerAdaptedInsetsContext
        : _SafeAreaInsetsContext2
    )();
    const insets = cornerAdaptation
      ? ((cornerInsets as CornerAdaptedInsets | null)?.[cornerAdaptation] ??
        regularInsets)
      : regularInsets;
    if (insets == null) {
      throw new Error(NO_INSETS_ERROR);
    }
    return insets;
  });
}
export function injectSafeAreaFrame(): Signal<Rect> {
  const _SafeAreaFrameContext2 = SafeAreaFrameContext.read();
  return computed((): Rect => {
    const frame = _SafeAreaFrameContext2();
    if (frame == null) {
      throw new Error(NO_INSETS_ERROR);
    }
    return frame;
  });
}
export type WithSafeAreaInsetsProps = {
  insets: EdgeInsets;
};
export
@Component({
  selector: 'WithSafeAreaInsets',
  standalone: true,
  imports: [NgComponentOutlet],
  template:
    '<ng-container [ngComponentOutlet]="component" [ngComponentOutletInputs]="outletInputs()" />',
})
class WithSafeAreaInsets {
  @Input()
  component: Type<unknown> | null = null;
  @Input()
  inputs?: Record<string, unknown>;
  @ViewChild(NgComponentOutlet)
  private outlet?: NgComponentOutlet<unknown>;
  private readonly added = this.setup();
  get instance(): unknown {
    return this.outlet?.componentInstance;
  }
  outletInputs(): Record<string, unknown> {
    return {
      ...this.inputs,
      ...this.added(),
    };
  }
  setup() {
    const insets = injectSafeAreaInsets();
    return computed(() => ({
      insets: insets(),
    }));
  }
}
export function injectSafeArea(): Signal<EdgeInsets> {
  const _useSafeAreaInsets = injectSafeAreaInsets();
  return computed((): EdgeInsets => _useSafeAreaInsets());
}
export
@Component({
  selector: 'SafeAreaConsumer',
  standalone: true,
  imports: [NgTemplateOutlet],
  template:
    '<ng-container [ngTemplateOutlet]="content ?? null" [ngTemplateOutletContext]="{ $implicit: value() }" />',
})
class SafeAreaConsumer {
  readonly value = SafeAreaInsetsContext.read();
  @ContentChild(TemplateRef)
  content?: TemplateRef<unknown>;
}
export const SafeAreaContext = SafeAreaInsetsContext;
