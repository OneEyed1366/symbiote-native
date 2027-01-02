import { deduceLayoutDirection as resolveLayoutDirection } from '../core/utils';
import { PortedElement } from '@symbiote-native/angular/port-runtime';
import { mountHandle } from '@symbiote-native/angular/port-runtime';
import { shownValue } from '@symbiote-native/angular/port-runtime';
import {
  Component,
  ElementRef,
  Input,
  NO_ERRORS_SCHEMA,
  TemplateRef,
  ViewChild,
  computed,
} from '@angular/core';
import type { Signal } from '@angular/core';
import {
  DescriptorOutlet,
  SymbioteHostPropsDirective,
  hostInstance,
} from '@symbiote-native/angular';
import { NgTemplateOutlet } from '@angular/common';
import type React from 'react';
import { I18nManager, Keyboard, Platform } from '@symbiote-native/angular';
import { injectLazyPages } from './useLazyPages';
import { childrenWithOverriddenStyle } from './utils';
import {
  Commands as PagerViewNativeCommands,
  type OnPageScrollEventData,
  type OnPageScrollStateChangedEventData,
  type OnPageSelectedEventData,
  type NativeProps as _NativePropsCodegen,
} from '../core/PagerViewNativeComponent';
type NativeProps = {
  [
    Key in keyof _NativePropsCodegen
  ]: _NativePropsCodegen[Key] extends infer Handler
    ? Handler extends (event: infer Event, ...rest: infer Rest) => infer Result
      ? Event extends import('react-native').NativeSyntheticEvent<infer Payload>
        ? (
            event: import('@symbiote-native/angular').INativeSyntheticEvent<Payload>,
            ...rest: Rest
          ) => Result
        : Handler
      : Handler
    : never;
};
export type SetPageOptions = {
  animation?: 'scroll' | 'direct';
};
export type PagerViewMethods = {
  setPage: (selectedPage: number, options?: SetPageOptions) => void;
  setPageWithoutAnimation: (selectedPage: number) => void;
  setScrollEnabled: (scrollEnabled: boolean) => void;
  pagerView: import('@symbiote-native/angular').IHostInstance;
};
export type PagerViewRef = import('@symbiote-native/angular').IHostInstance &
  PagerViewMethods;
type LazyProps = {
  lazy?: boolean;
  lazyPreloadDistance?: number;
  renderLazyPlaceholder?: (index: number) =>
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
};
export type PagerViewProps = Omit<NativeProps, 'layoutDirection'> &
  LazyProps & {
    layoutDirection?: 'ltr' | 'rtl' | 'locale';
    ref?: React.Ref<PagerViewRef>;
  };
type NativeInstance = import('@symbiote-native/angular').IHostInstance;
function bindCommand<Args extends unknown[]>(
  ref: React.RefObject<NativeInstance | null>,
  command: (view: NativeInstance, ...args: Args) => void,
) {
  return (...args: Args) => {
    if (ref.current) {
      command(ref.current, ...args);
    }
  };
}
function deduceLayoutDirection(layoutDirection: PagerViewProps['layoutDirection']) {
  return resolveLayoutDirection(layoutDirection, I18nManager.isRTL);
}
function setupPagerView(
  _inputs: Signal<
    Partial<
      PagerViewProps & {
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
      }
    >
  >,
) {
  const _bound = computed(() => {
    const {
      lazy = false,
      lazyPreloadDistance = 1,
      renderLazyPlaceholder,
      ...props
    } = _inputs();
    return {
      lazy,
      lazyPreloadDistance,
      renderLazyPlaceholder,
      props,
    };
  });
  const lazy = computed(() => _bound().lazy);
  const props = computed(() => _bound().props);
  const nativeRef: {
    current: import('@symbiote-native/angular').IHostInstance | null;
  } = {
    current: null,
  };
  const isScrolling = {
    current: false,
  };
  const _useLazyPages = injectLazyPages(
    computed(() => ({
      lazy: computed(
        () =>
          computed(() => {
            const {
              lazy = false,
              lazyPreloadDistance = 1,
              renderLazyPlaceholder,
              ...props
            } = _inputs();
            return {
              lazy,
              lazyPreloadDistance,
              renderLazyPlaceholder,
              props,
            };
          })().lazy,
      )(),
      preloadDistance: computed(
        () =>
          computed(() => {
            const {
              lazy = false,
              lazyPreloadDistance = 1,
              renderLazyPlaceholder,
              ...props
            } = _inputs();
            return {
              lazy,
              lazyPreloadDistance,
              renderLazyPlaceholder,
              props,
            };
          })().lazyPreloadDistance,
      )(),
      initialPage:
        computed(
          () =>
            computed(() => {
              const {
                lazy = false,
                lazyPreloadDistance = 1,
                renderLazyPlaceholder,
                ...props
              } = _inputs();
              return {
                lazy,
                lazyPreloadDistance,
                renderLazyPlaceholder,
                props,
              };
            })().props,
        )().initialPage ?? 0,
      children: computed(
        () =>
          computed(() => {
            const {
              lazy = false,
              lazyPreloadDistance = 1,
              renderLazyPlaceholder,
              ...props
            } = _inputs();
            return {
              lazy,
              lazyPreloadDistance,
              renderLazyPlaceholder,
              props,
            };
          })().props,
      )().children,
      renderPlaceholder: computed(
        () =>
          computed(() => {
            const {
              lazy = false,
              lazyPreloadDistance = 1,
              renderLazyPlaceholder,
              ...props
            } = _inputs();
            return {
              lazy,
              lazyPreloadDistance,
              renderLazyPlaceholder,
              props,
            };
          })().renderLazyPlaceholder,
      )(),
    })),
  );
  const _readHandle = mountHandle(() => {
    const _setCurrent = _useLazyPages().setCurrent;
    const instance = nativeRef.current;
    if (!instance) {
      return null;
    }
    const setPage = bindCommand(nativeRef, PagerViewNativeCommands.setPage);
    return Object.assign(instance, {
      setPage: (selectedPage: number, options?: SetPageOptions) => {
        _setCurrent?.(selectedPage);
        setPage(selectedPage, options?.animation ?? 'scroll');
      },
      setPageWithoutAnimation: (selectedPage: number) => {
        _setCurrent?.(selectedPage);
        bindCommand(
          nativeRef,
          PagerViewNativeCommands.setPageWithoutAnimation,
        )(selectedPage);
      },
      setScrollEnabled: bindCommand(
        nativeRef,
        PagerViewNativeCommands.setScrollEnabledImperatively,
      ),
      pagerView: instance,
    });
  }, [() => _useLazyPages().setCurrent]);
  const handle = {
    get measure() {
      return _readHandle('measure');
    },
    get measureInWindow() {
      return _readHandle('measureInWindow');
    },
    get measureLayout() {
      return _readHandle('measureLayout');
    },
    get setNativeProps() {
      return _readHandle('setNativeProps');
    },
    get focus() {
      return _readHandle('focus');
    },
    get blur() {
      return _readHandle('blur');
    },
    get setPage() {
      return _readHandle('setPage');
    },
    get setPageWithoutAnimation() {
      return _readHandle('setPageWithoutAnimation');
    },
    get setScrollEnabled() {
      return _readHandle('setScrollEnabled');
    },
    get pagerView() {
      return _readHandle('pagerView');
    },
  };
  const onPageScroll = (
    e: import('@symbiote-native/angular').INativeSyntheticEvent<OnPageScrollEventData>,
  ) => {
    props().onPageScroll?.(e);
    _useLazyPages().onScroll(
      e.nativeEvent.position,
      e.nativeEvent.offset,
      isScrolling.current,
    );
  };
  const onPageScrollStateChanged = (
    e: import('@symbiote-native/angular').INativeSyntheticEvent<OnPageScrollStateChangedEventData>,
  ) => {
    const _props = props();
    _props.onPageScrollStateChanged?.(e);
    isScrolling.current = e.nativeEvent.pageScrollState === 'dragging';
    if (
      isScrolling.current &&
      Platform.OS === 'android' &&
      _props.keyboardDismissMode === 'on-drag'
    ) {
      Keyboard.dismiss();
    }
  };
  const onPageSelected = (
    e: import('@symbiote-native/angular').INativeSyntheticEvent<OnPageSelectedEventData>,
  ) => {
    props().onPageSelected?.(e);
    _useLazyPages().onSelect(e.nativeEvent.position);
  };
  const onMoveShouldSetResponderCapture = (
    e: Parameters<
      NonNullable<
        (PagerViewProps & {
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
        })['onMoveShouldSetResponderCapture']
      >
    >[0],
  ) => isScrolling.current || !!props().onMoveShouldSetResponderCapture?.(e);
  const iosPageMargin = computed(() =>
    Platform.OS === 'ios' ? (props().pageMargin ?? 0) : 0,
  );
  return {
    nativeProps: computed(() => {
      const _lazy = lazy();
      const _iosPageMargin = iosPageMargin();
      const _props2 = props();
      return {
        ..._props2,
        style: [
          _props2.style,
          _iosPageMargin
            ? {
                marginHorizontal: -_iosPageMargin / 2,
              }
            : null,
        ],
        layoutDirection: deduceLayoutDirection(_props2.layoutDirection),
        onPageScroll: _lazy ? onPageScroll : _props2.onPageScroll,
        onPageScrollStateChanged: onPageScrollStateChanged,
        onPageSelected: _lazy ? onPageSelected : _props2.onPageSelected,
        onMoveShouldSetResponderCapture: onMoveShouldSetResponderCapture,
      };
    }),
    rootRef: computed(() => nativeRef),
    drawn0Value: computed(() =>
      shownValue(
        childrenWithOverriddenStyle(_useLazyPages().children, iosPageMargin()),
      ),
    ),
    handle: handle,
  };
}
@Component({
  selector: 'PagerView',
  standalone: true,
  imports: [SymbioteHostPropsDirective, DescriptorOutlet, NgTemplateOutlet],
  schemas: [NO_ERRORS_SCHEMA],
  template:
    '<RNCViewPager #root [symbioteHostProps]="scope.nativeProps()">@for (shown of scope.drawn0Value(); track shown.key) { @if (shown.node) { <symbiote-descriptor-outlet [node]="shown.node" /> } @else if (shown.template) { <ng-container [ngTemplateOutlet]="shown.template" /> } @else { {{ shown.text }} } }</RNCViewPager>',
})
export class _PagerView extends PortedElement<
  PagerViewProps & {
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
  },
  ReturnType<typeof setupPagerView>
> {
  @Input()
  scrollEnabled?: (PagerViewProps & {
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
  })['scrollEnabled'] = undefined;
  @Input()
  initialPage?: (PagerViewProps & {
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
  })['initialPage'] = undefined;
  @Input()
  orientation?: (PagerViewProps & {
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
  })['orientation'] = undefined;
  @Input()
  offscreenPageLimit?: (PagerViewProps & {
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
  })['offscreenPageLimit'] = undefined;
  @Input()
  pageMargin?: (PagerViewProps & {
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
  })['pageMargin'] = undefined;
  @Input()
  overScrollMode?: (PagerViewProps & {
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
  })['overScrollMode'] = undefined;
  @Input()
  overdrag?: (PagerViewProps & {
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
  })['overdrag'] = undefined;
  @Input()
  keyboardDismissMode?: (PagerViewProps & {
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
  })['keyboardDismissMode'] = undefined;
  @Input()
  onPageScroll?: (PagerViewProps & {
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
  })['onPageScroll'] = undefined;
  @Input()
  onPageSelected?: (PagerViewProps & {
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
  })['onPageSelected'] = undefined;
  @Input()
  onPageScrollStateChanged?: (PagerViewProps & {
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
  })['onPageScrollStateChanged'] = undefined;
  @Input()
  lazy?: (PagerViewProps & {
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
  })['lazy'] = undefined;
  @Input()
  lazyPreloadDistance?: (PagerViewProps & {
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
  })['lazyPreloadDistance'] = undefined;
  @Input()
  renderLazyPlaceholder?: (PagerViewProps & {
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
  })['renderLazyPlaceholder'] = undefined;
  @Input()
  layoutDirection?: (PagerViewProps & {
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
  })['layoutDirection'] = undefined;
  @Input()
  children?: (PagerViewProps & {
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
  })['children'] = undefined;
  private readonly rootAttach = this.hostRef(node =>
    this.handOver(this.scope.rootRef(), node),
  );
  @ViewChild('root', {
    read: ElementRef,
  })
  set root(ref: ElementRef<unknown> | undefined) {
    this.rootAttach(hostInstance(ref?.nativeElement) ?? null);
  }
  get ['measure'](): ReturnType<typeof setupPagerView>['handle']['measure'] {
    return this.scope.handle['measure'];
  }
  get ['measureInWindow'](): ReturnType<
    typeof setupPagerView
  >['handle']['measureInWindow'] {
    return this.scope.handle['measureInWindow'];
  }
  get ['measureLayout'](): ReturnType<
    typeof setupPagerView
  >['handle']['measureLayout'] {
    return this.scope.handle['measureLayout'];
  }
  get ['setNativeProps'](): ReturnType<
    typeof setupPagerView
  >['handle']['setNativeProps'] {
    return this.scope.handle['setNativeProps'];
  }
  get ['focus'](): ReturnType<typeof setupPagerView>['handle']['focus'] {
    return this.scope.handle['focus'];
  }
  get ['blur'](): ReturnType<typeof setupPagerView>['handle']['blur'] {
    return this.scope.handle['blur'];
  }
  get ['setPage'](): ReturnType<typeof setupPagerView>['handle']['setPage'] {
    return this.scope.handle['setPage'];
  }
  get ['setPageWithoutAnimation'](): ReturnType<
    typeof setupPagerView
  >['handle']['setPageWithoutAnimation'] {
    return this.scope.handle['setPageWithoutAnimation'];
  }
  get ['setScrollEnabled'](): ReturnType<
    typeof setupPagerView
  >['handle']['setScrollEnabled'] {
    return this.scope.handle['setScrollEnabled'];
  }
  get ['pagerView'](): ReturnType<
    typeof setupPagerView
  >['handle']['pagerView'] {
    return this.scope.handle['pagerView'];
  }
  protected readonly setup = setupPagerView;
}
export const PagerView = _PagerView;
export type PagerView = PagerViewRef;
