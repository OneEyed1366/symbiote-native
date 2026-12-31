import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  Component,
  Input,
  ViewChild,
  signal,
  type OnDestroy,
} from '@angular/core';
import { describe, expect, it } from 'vitest';
import {
  SYMBIOTE_ELEMENTS,
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const REAL_CREATE_NATIVE_WRAPPER = resolve(
  __dirname,
  '../../../node_modules/react-native-gesture-handler/src/v3/createNativeWrapper.tsx',
);

const DETECTORS = `
  import React from 'react';
  export enum GestureDetectorType { Native = 0, Virtual = 1, Intercepting = 2 }
  export function NativeDetector({ gesture, children }: { gesture: unknown; children: React.ReactNode }) {
    return <>{children}</>;
  }
  export function VirtualDetector({ gesture, children }: { gesture: unknown; children: React.ReactNode }) {
    return <>{children}</>;
  }
  export function InterceptingGestureDetector({ gesture, children }: { gesture: unknown; children: React.ReactNode }) {
    return <>{children}</>;
  }
`;

const GESTURE_HOOKS = `
  export function useNativeGesture(config: Record<string, unknown>) {
    return config;
  }
`;

const HOOK_UTILS = `
  export const NativeWrapperProps = new Set(['waitFor', 'simultaneousHandlers', 'shouldActivateOnStart']);
`;

const LIVE_FACTORY = `
  import React, { useEffect } from 'react';
  import { DetectorA, DetectorB } from './detectors';
  import { useNativeGesture } from './hooks';
  import { WrapperProps } from './utils';

  export default function createWrapper<TRef = unknown, TProps extends object = object>(
    Component: React.ComponentType<TProps>,
    config: Readonly<Record<string, unknown>> = {},
    kind: 'a' | 'b' = 'a',
    countAsHandled = true,
  ) {
    const Wrapped = (props: TProps & Record<string, unknown> & { onGestureUpdate?: (gesture: unknown) => void }) => {
      const { ref, onGestureUpdate, ...restProps } = props;
      const { gestureHandlerProps, childProps } = Object.keys(restProps).reduce(
        (res, key) => {
          if (WrapperProps.has(key)) {
            res.gestureHandlerProps[key] = props[key];
          } else {
            res.childProps[key] = props[key];
          }
          return res;
        },
        {
          gestureHandlerProps: { ...config } as Record<string, unknown>,
          childProps: {
            enabled: props.enabled,
            testID: props.testID,
          } as Record<string, unknown>,
        },
      );
      gestureHandlerProps.disableReanimated = true;
      if (!countAsHandled) {
        gestureHandlerProps.countAsHandled = false;
      }
      const native = useNativeGesture(gestureHandlerProps);
      useEffect(() => {
        onGestureUpdate?.(native);
      }, [native, onGestureUpdate]);
      const DetectorComponent = kind === 'b' ? DetectorB : DetectorA;
      return (
        <DetectorComponent gesture={native}>
          <Component {...childProps} ref={ref} />
        </DetectorComponent>
      );
    };
    Wrapped.displayName = Component?.displayName || 'Wrapped';
    return Wrapped;
  }
`;

const LIVE_DETECTORS = `
  import React from 'react';
  import { View } from 'react-native';
  export function DetectorA({ gesture, children }: { gesture?: { disableReanimated?: boolean; countAsHandled?: boolean; tag?: string }; children?: React.ReactNode }) {
    return <View testID={\`detector-a:\${gesture?.tag ?? ''}:\${String(gesture?.countAsHandled ?? true)}\`}>{children}</View>;
  }
  export function DetectorB({ gesture, children }: { gesture?: { disableReanimated?: boolean; countAsHandled?: boolean; tag?: string }; children?: React.ReactNode }) {
    return <View testID={\`detector-b:\${gesture?.tag ?? ''}:\${String(gesture?.countAsHandled ?? true)}\`}>{children}</View>;
  }
`;

const LIVE_HOOKS = `
  export function useNativeGesture(config: Record<string, unknown>) {
    return config;
  }
`;

const LIVE_UTILS = `
  export const WrapperProps = new Set(['tag']);
`;

describe('Angular nested component factory (createNativeWrapper)', () => {
  it('ports the real v3/createNativeWrapper.tsx without JSX children refusal', () => {
    const source = readFileSync(REAL_CREATE_NATIVE_WRAPPER, 'utf8');
    const port = portSource(
      'angular-real-create-native-wrapper',
      {
        'index.ts': "export { default } from './createNativeWrapper';\n",
        'createNativeWrapper.tsx': source,
        'detectors/index.tsx': DETECTORS,
        'detectors/NativeDetector.tsx': DETECTORS,
        'detectors/VirtualDetector/VirtualDetector.tsx': DETECTORS,
        'hooks/gestures.ts': GESTURE_HOOKS,
        'hooks/gestures/native/NativeTypes.ts':
          'export type NativeGestureConfig = Record<string, unknown>;',
        'hooks/utils.ts': HOOK_UTILS,
        'types.ts':
          'export type InternalConfigProps<T> = { countNativeAsHandled?: boolean; ref?: T };',
        'types/NativeWrapperType.ts':
          'export type NativeWrapperProperties<T> = { ref?: T; onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER?: (g: unknown) => void; enabled?: boolean; hitSlop?: number; testID?: string; [k: string]: unknown }; export type WrapperSpecificProperties<T> = { ref?: T };',
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'createNativeWrapper')).toBe('ported');
    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['createNativeWrapper.ts'], aotDir);
  });

  it('preserves config, ref, projection, and updates without recreating the inner instance', async () => {
    const port = portSource(
      'angular-live-nested-factory',
      {
        'index.ts': "export { default } from './createWrapper';\n",
        'createWrapper.tsx': LIVE_FACTORY,
        'detectors.tsx': LIVE_DETECTORS,
        'hooks.ts': LIVE_HOOKS,
        'utils.ts': LIVE_UTILS,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'createWrapper')).toBe('ported');
    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['createWrapper.ts'], aotDir);
    const { default: CreateWrapper } = (await import(
      /* @vite-ignore */ `${aotDir}/createWrapper.js`
    )) as { default: new () => { instance: unknown } };

    let destroyedCount = 0;
    @Component({
      selector: 'inner-box',
      standalone: true,
      imports: [SYMBIOTE_ELEMENTS],
      template: `<view [testID]="testID"
        ><text>{{ title }}</text
        ><ng-content
      /></view>`,
    })
    class InnerBox implements OnDestroy {
      @Input() title = '';
      @Input() testID = '';
      @Input() enabled?: boolean;
      ngOnDestroy(): void {
        destroyedCount += 1;
      }
    }

    let lastGesture: Record<string, unknown> | undefined;
    const onGestureUpdate = (g: Record<string, unknown>) => {
      lastGesture = g;
    };
    const state = {
      config: signal<Record<string, unknown>>({ tag: 'first' }),
      kind: signal<'a' | 'b'>('a'),
      countAsHandled: signal(true),
      inputs: signal<Record<string, unknown>>({
        title: 'one',
        testID: 'inner-id',
        onGestureUpdate,
      }),
      wrapper: undefined as { instance: unknown } | undefined,
    };

    @Component({
      selector: 'nested-factory-app',
      standalone: true,
      imports: [CreateWrapper, SYMBIOTE_ELEMENTS],
      template: `<CreateWrapper
        [component]="inner"
        [config]="state.config()"
        [kind]="state.kind()"
        [countAsHandled]="state.countAsHandled()"
        [inputs]="state.inputs()"
        ><text>projected</text></CreateWrapper
      >`,
    })
    class App {
      readonly inner = InnerBox;
      readonly state = state;
      @ViewChild(CreateWrapper) set wrapper(value: { instance: unknown }) {
        state.wrapper = value;
      }
    }

    for (const tag of ['inner-box', 'nested-factory-app']) {
      registerComposedComponent(tag);
    }

    const fabric = installRecordingFabric();
    const live = createLiveTree(fabric);
    const rootTag = 90_971;
    const tick = (): Promise<void> => new Promise(done => setTimeout(done, 0));

    mount(rootTag, App);
    try {
      await tick();
      await tick();

      const firstInstance = state.wrapper?.instance;
      expect(firstInstance).toBeInstanceOf(InnerBox);
      const hasTestId = (id: string) =>
        live.findLive(live.appRoot(), node => node.props.testID === id) !==
        undefined;
      expect(hasTestId('detector-a:first:true')).toBe(true);
      expect(live.serialize(live.appRoot())).toContain('RCTRawText "one"');
      expect(live.serialize(live.appRoot())).toContain(
        'RCTRawText "projected"',
      );
      expect(lastGesture?.disableReanimated).toBe(true);
      expect(lastGesture?.tag).toBe('first');

      state.inputs.set({ title: 'two', testID: 'inner-id', onGestureUpdate });
      await tick();
      await tick();

      expect(state.wrapper?.instance).toBe(firstInstance);
      expect(destroyedCount).toBe(0);
      expect(live.serialize(live.appRoot())).toContain('RCTRawText "two"');
      expect(live.serialize(live.appRoot())).toContain(
        'RCTRawText "projected"',
      );

      state.config.set({ tag: 'second' });
      state.countAsHandled.set(false);
      await tick();
      await tick();

      expect(state.wrapper?.instance).toBe(firstInstance);
      expect(hasTestId('detector-a:second:false')).toBe(true);
      expect(lastGesture?.countAsHandled).toBe(false);

      state.kind.set('b');
      await tick();
      await tick();

      expect(hasTestId('detector-b:second:false')).toBe(true);
      expect(live.serialize(live.appRoot())).toContain('RCTRawText "two"');
      expect(live.serialize(live.appRoot())).toContain(
        'RCTRawText "projected"',
      );
    } finally {
      unmount(rootTag);
    }
  });

  it('preserves own enumerable __proto__ and symbol keys in innerInputs', async () => {
    const spreadFactory = `
      import React from 'react';
      import { DetectorA } from './detectors';
      export default function createSpreadWrapper<TRef = unknown, TProps = unknown>(
        Component: React.ComponentType<TProps>,
      ) {
        const Wrapped = (props: TProps & { ref?: React.Ref<TRef> }) => {
          const { ref, ...rest } = props;
          return (
            <DetectorA>
              <Component {...rest} ref={ref} />
            </DetectorA>
          );
        };
        return Wrapped;
      }
    `;
    const port = portSource(
      'angular-nested-spread-parity',
      {
        'index.ts': "export { default } from './createSpreadWrapper';\n",
        'createSpreadWrapper.tsx': spreadFactory,
        'detectors.tsx': LIVE_DETECTORS,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(port, 'createSpreadWrapper')).toBe('ported');
    const aotDir = `${port.outDir}-aot`;
    buildAngularPort(port.outDir, ['createSpreadWrapper.ts'], aotDir);
    const { default: CreateWrapper } = (await import(
      /* @vite-ignore */ `${aotDir}/createSpreadWrapper.js`
    )) as {
      default: new () => {
        component: unknown;
        inputs: Record<string | symbol, unknown>;
        innerInputs(outlet: unknown): Record<string | symbol, unknown>;
      };
    };

    @Component({
      selector: 'spread-inner-box',
      standalone: true,
      imports: [SYMBIOTE_ELEMENTS],
      template: `<view [testID]="testID"
        ><text>{{ title }}</text></view
      >`,
    })
    class SpreadInnerBox {
      @Input() title = '';
      @Input() testID = '';
    }

    let capturedWrapper:
      | {
          inputs: Record<string | symbol, unknown>;
          innerInputs(outlet: unknown): Record<string | symbol, unknown>;
        }
      | undefined;

    @Component({
      selector: 'spread-factory-app',
      standalone: true,
      imports: [CreateWrapper, SYMBIOTE_ELEMENTS],
      template: `<CreateSpreadWrapper [component]="inner" />`,
    })
    class SpreadApp {
      readonly inner = SpreadInnerBox;
      @ViewChild(CreateWrapper) set wrapper(value: {
        inputs: Record<string | symbol, unknown>;
        innerInputs(outlet: unknown): Record<string | symbol, unknown>;
      }) {
        capturedWrapper = value;
      }
    }

    for (const tag of ['spread-inner-box', 'spread-factory-app']) {
      registerComposedComponent(tag);
    }

    installRecordingFabric();
    const rootTag = 90_972;
    const tick = (): Promise<void> => new Promise(done => setTimeout(done, 0));

    mount(rootTag, SpreadApp);
    try {
      await tick();
      await tick();
      expect(capturedWrapper).toBeDefined();
      const sym = Symbol('extra');
      const input = Object.defineProperty(
        { title: 'one', testID: 'inner-id', [sym]: 'sym-val' } as Record<
          string | symbol,
          unknown
        >,
        '__proto__',
        { value: 'proto-val', enumerable: true, configurable: true },
      );
      capturedWrapper!.inputs = input;
      const { ...expected } = input;
      const forwarded = capturedWrapper!.innerInputs({});
      expect(Object.prototype.hasOwnProperty.call(forwarded, '__proto__')).toBe(
        Object.prototype.hasOwnProperty.call(expected, '__proto__'),
      );
      expect(forwarded['__proto__']).toBe(expected['__proto__']);
      expect(forwarded[sym]).toBe(expected[sym]);
      expect(forwarded.title).toBe(expected.title);
      expect(Object.getPrototypeOf(forwarded)).toBe(Object.prototype);
    } finally {
      unmount(rootTag);
    }
  });

  describe('refuses unsound nested factory shapes', () => {
    const refuseCase = (name: string, body: string) => {
      const port = portSource(
        `angular-nested-refuse-${name}`,
        {
          'index.tsx': `
            import React from 'react';
            import { View } from 'react-native';
            const Outer = ({ children }: { children?: React.ReactNode; ref?: unknown; gesture?: unknown }) => <View>{children}</View>;
            export function makeWrapper(Wrapped: React.ComponentType<Record<string, unknown>>) {
              const Inner = (props: Record<string, unknown>) => {
                ${body}
              };
              return Inner;
            }
          `,
        },
        PORT_TARGET.angular,
      );
      return statusOf(port, 'makeWrapper');
    };

    it('refuses an intrinsic outer tag', () => {
      expect(
        refuseCase(
          'intrinsic',
          'const { ref, ...rest } = props; return <View><Wrapped {...rest} ref={ref} /></View>;',
        ),
      ).toContain('JSX children');
    });

    it('refuses an outer ref attribute', () => {
      expect(
        refuseCase(
          'outer-ref',
          'const { ref, ...rest } = props; return <Outer ref={ref}><Wrapped {...rest} /></Outer>;',
        ),
      ).toContain('JSX children');
    });

    it('refuses multiple children', () => {
      expect(
        refuseCase(
          'multi',
          'const { ref, ...rest } = props; return <Outer><Wrapped {...rest} ref={ref} /><View /></Outer>;',
        ),
      ).toContain('JSX children');
    });

    it('refuses destructuring children away before rest', () => {
      expect(
        refuseCase(
          'drop-children',
          'const { children, ref, ...rest } = props; return <Outer><Wrapped {...rest} ref={ref} /></Outer>;',
        ),
      ).toContain('JSX children');
    });

    it('refuses a child with its own children', () => {
      expect(
        refuseCase(
          'grandchild',
          'const { ref, ...rest } = props; return <Outer><Wrapped {...rest} ref={ref}><View /></Wrapped></Outer>;',
        ),
      ).toContain('JSX children');
    });

    it('refuses a ref other than the forwarded one', () => {
      expect(
        refuseCase(
          'other-ref',
          'const other = { current: null }; return <Outer><Wrapped {...props} ref={other} /></Outer>;',
        ),
      ).toContain('ref other than the forwarded one');
    });
  });
});
