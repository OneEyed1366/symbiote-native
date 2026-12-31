import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

describe('Angular gesture-handler generator fixes', () => {
  it('widens FlatListProps with generic ItemT and refreshControl when a component destructures it', () => {
    const ported = portSource(
      'angular-flatlist-refresh-control',
      {
        'index.ts': "export { WrappedList } from './WrappedList';",
        'WrappedList.tsx': `
          import * as React from 'react';
          import type { FlatListProps as RNFlatListProps } from 'react-native';
          import { FlatList as RNFlatList } from 'react-native';

          export const WrappedList = <ItemT,>(
            props: Omit<RNFlatListProps<ItemT>, 'renderScrollComponent'> & {
              waitFor?: unknown;
            },
          ) => {
            const { refreshControl, waitFor, ...rest } = props;
            return (
              <RNFlatList
                {...rest}
                refreshControl={
                  refreshControl
                    ? React.cloneElement(refreshControl, { ref: undefined })
                    : undefined
                }
              />
            );
          };
        `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'WrappedList')).toBe('ported');
    const code = readFileSync(join(ported.outDir, 'WrappedList.ts'), 'utf8');
    expect(code).toMatch(
      /type RNFlatListProps<ItemT> = .*<ItemT> & \{\s*refreshControl\?:/,
    );
    expect(code).toMatch(
      /refreshControl\?:\s*\{\s*props:\s*object;\s*\}\s*\|\s*null;/,
    );
  });

  it('lists inputs for list props omitting both renderScrollComponent and ref', () => {
    const ported = portSource(
      'angular-flatlist-omit-ref',
      {
        'index.ts': "export { LegacyList } from './LegacyList';",
        'LegacyList.tsx': `
          import * as React from 'react';
          import type { FlatListProps as RNFlatListProps } from 'react-native';
          import { FlatList as RNFlatList } from 'react-native';

          export const LegacyList = <ItemT,>(
            props: Omit<RNFlatListProps<ItemT>, 'renderScrollComponent' | 'ref'> & {
              waitFor?: unknown;
            },
          ) => {
            const { waitFor, ...rest } = props;
            return <RNFlatList {...rest} />;
          };
        `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'LegacyList')).toBe('ported');
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it('narrows KeptComponent wrapper refs before passing to handOver in @ViewChild setter', () => {
    const ported = portSource(
      'angular-kept-wrap-viewchild-narrow',
      {
        'index.ts': "export { Detector } from './Detector';",
        'Wrap.tsx': `
          import React from 'react';
          export class Wrap extends React.Component<{ onEvent?: unknown; children?: React.ReactNode }> {
            override componentDidUpdate() {}
            override render() {
              return this.props.children ?? null;
            }
          }
        `,
        'Detector.tsx': `
          import React from 'react';
          import { Wrap } from './Wrap';

          export function Detector({ children }: { children?: React.ReactNode }) {
            const state = React.useRef<{ viewRef: React.Component | null }>({ viewRef: null });
            const handleRef = React.useCallback((ref: React.Component | null) => {
              state.current.viewRef = ref;
            }, []);
            return <Wrap ref={handleRef}>{children}</Wrap>;
          }
        `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'Detector')).toBe('ported');
    const errors = typecheckPort(ported.outDir, PORT_TARGET.angular);
    expect(
      errors.filter(error => error.includes('is not assignable to parameter')),
    ).toEqual([]);
  });

  it('keeps non-props MutableRefObject ref fields on config interfaces when .ref.current is accessed', () => {
    const ported = portSource(
      'angular-config-ref-field',
      {
        'index.ts': "export { BaseGesture } from './gesture';",
        'gesture.ts': `
          import type React from 'react';

          export interface CommonGestureConfig {
            enabled?: boolean;
          }

          export interface BaseGestureConfig
            extends CommonGestureConfig,
              Record<string, unknown> {
            ref?: React.MutableRefObject<BaseGesture | undefined>;
          }

          export class BaseGesture {
            public config: BaseGestureConfig = {};

            withRef(ref: React.MutableRefObject<BaseGesture | undefined>) {
              this.config.ref = ref;
              return this;
            }

            initialize() {
              if (this.config.ref) {
                this.config.ref.current = this;
              }
            }
          }
        `,
      },
      PORT_TARGET.angular,
    );
    const code = readFileSync(join(ported.outDir, 'gesture.ts'), 'utf8');
    expect(code).toMatch(
      /ref\?:\s*React\.MutableRefObject<BaseGesture \| undefined>;/,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it('rewrites ambient React.Component in type files to PortedComponent', () => {
    const ported = portSource(
      'angular-ambient-react-component',
      {
        'package.json': JSON.stringify({ name: 'ambient-react-pkg' }),
        'index.ts':
          "export { useViewRefHandler } from './handlers/useViewRefHandler'; export type { DetectorState } from './handlers/types';",
        'handlers/types.ts': `
          export interface DetectorState {
            firstRender: boolean;
            viewRef: React.Component | null;
          }
        `,
        'handlers/useViewRefHandler.ts': `
          import type React from 'react';
          import type { DetectorState } from './types';

          export function useViewRefHandler(state: DetectorState) {
            return (ref: React.Component | null) => {
              state.viewRef = ref;
            };
          }
        `,
      },
      PORT_TARGET.angular,
    );
    const typesCode = readFileSync(
      join(ported.outDir, 'handlers/types.ts'),
      'utf8',
    );
    expect(typesCode).toContain('PortedComponent | null');
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it('omits unused destructured locals excluded from rest props', () => {
    const ported = portSource(
      'angular-unused-rest-destructured',
      {
        'index.tsx': `
          import React from 'react';
          import { View, type ViewProps } from 'react-native';

          interface Props extends ViewProps {
            droppedA?: boolean;
            droppedB?: string;
            kept?: string;
          }

          export function DropProps({
            droppedA,
            droppedB,
            kept,
            ...remainingProps
          }: Props) {
            return <View testID={kept} {...remainingProps} />;
          }
        `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'DropProps')).toBe('ported');
    const code = readFileSync(join(ported.outDir, 'index.ts'), 'utf8');
    expect(code).not.toMatch(/const droppedA = /);
    expect(code).not.toMatch(/const droppedB = /);
    expect(code).toMatch(
      /droppedA,\s*droppedB,\s*kept,\s*\.\.\.remainingProps/,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it('lowers named-imported React 19 context elements to providers', () => {
    const ported = portSource(
      'angular-named-context-provider',
      {
        'index.ts': "export { Wrapper } from './Wrapper';",
        'ctx.ts': `
          import { createContext } from 'react';
          export type CtxValue = { active: boolean };
          export const SampleContext = createContext<CtxValue | null>(null);
        `,
        'Wrapper.tsx': `
          import React from 'react';
          import { View } from 'react-native';
          import { SampleContext } from './ctx';

          export function Wrapper({ children }: { children?: React.ReactNode }) {
            const value = { active: true };
            return (
              <SampleContext value={value}>
                <View>{children}</View>
              </SampleContext>
            );
          }
        `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'Wrapper')).toBe('ported');
    const code = readFileSync(join(ported.outDir, 'Wrapper.ts'), 'utf8');
    expect(code).toContain('SampleContext.provide');
    expect(code).not.toMatch(/imports:\s*\[[^\]]*SampleContext/);
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it('instantiates generic setup with class type parameters', () => {
    const ported = portSource(
      'angular-generic-detector-setup',
      {
        'index.tsx': `
          import React from 'react';
          import { View } from 'react-native';

          export interface Handler<TConfig, TData, TExtended extends TData> {
            config: TConfig;
            onEvent: (event: TExtended) => void;
          }

          export interface DetectorProps<TConfig, TData, TExtended extends TData> {
            handler: Handler<TConfig, TData, TExtended>;
            testID?: string;
          }

          export function Detector<TConfig, TData, TExtended extends TData>({
            handler,
            testID,
          }: DetectorProps<TConfig, TData, TExtended>) {
            const onTouch = (event: TExtended) => handler.onEvent(event);
            return <View testID={testID ?? String(handler.config)} onLayout={() => onTouch} />;
          }
        `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'Detector')).toBe('ported');
    const code = readFileSync(join(ported.outDir, 'index.ts'), 'utf8');
    expect(code).toContain(
      'protected readonly setup = setupDetector<TConfig, TData, TExtended>;',
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it('rewrites interface extends React.Component in ambient type files to PortedComponent', () => {
    const ported = portSource(
      'angular-ambient-interface-extends-component',
      {
        'package.json': JSON.stringify({ name: 'ambient-extends-pkg' }),
        'index.ts':
          "export { MountRegistry } from './mountRegistry'; export { default as Sample } from './Sample';",
        'Sample.tsx': `
          import React from 'react';
          import { View } from 'react-native';
          export default class Sample extends React.Component<object, { count: number }> {
            state = { count: 0 };
            bump = () => this.setState({ count: this.state.count + 1 });
            render() {
              return <View testID={String(this.state.count)} />;
            }
          }
        `,
        'mountRegistry.ts': `
          interface ReactComponentWithHandlerTag extends React.Component {
            handlerTag: number;
          }
          export type GestureMountListener = (gesture: ReactComponentWithHandlerTag) => void;
          export class MountRegistry {
            private static mountListeners = new Set<GestureMountListener>();
            static gestureHandlerWillMount(handler: React.Component) {
              this.mountListeners.forEach(listener =>
                listener(handler as ReactComponentWithHandlerTag),
              );
            }
          }
        `,
      },
      PORT_TARGET.angular,
    );
    const code = readFileSync(join(ported.outDir, 'mountRegistry.ts'), 'utf8');
    expect(code).toContain('extends PortedComponent');
    const errors = typecheckPort(ported.outDir, PORT_TARGET.angular);
    expect(errors.filter(e => e.startsWith('mountRegistry.ts:'))).toEqual([]);
  });

  it('snapshots repeated Signal parameter reads inside hook computed bodies for narrowing', () => {
    const ported = portSource(
      'angular-hook-signal-param-narrow',
      {
        'index.ts': "export { Wrapper } from './Wrapper';",
        'Wrapper.tsx': `
          import React from 'react';
          import { View } from 'react-native';
          import { useCallbacks } from './useCallbacks';
          export function Wrapper({ active }: { active: boolean }) {
            const cb = useCallbacks({ dispatchesAnimatedEvents: active });
            return <View testID={cb ? 'on' : 'off'} />;
          }
        `,
        'useCallbacks.ts': `
          import { useMemo } from 'react';
          type AnimatedEvent = { kind: 'animated' };
          type Config = { onUpdate?: ((e: number) => void) | AnimatedEvent; dispatchesAnimatedEvents?: boolean };
          function isAnimated(value: unknown): value is AnimatedEvent {
            return typeof value === 'object' && value !== null && 'kind' in value;
          }
          function checkAnimated(value: AnimatedEvent): void {
            void value.kind;
          }
          export function useCallbacks(config: Config) {
            const flag = useMemo(() => config.dispatchesAnimatedEvents, [config]);
            if (flag && isAnimated(config.onUpdate)) {
              checkAnimated(config.onUpdate);
            }
            return config.onUpdate;
          }
        `,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'useCallbacks')).toBe('ported');
    const code = readFileSync(join(ported.outDir, 'useCallbacks.ts'), 'utf8');
    expect(code).toMatch(/const _config\d* = config\(\)/);
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });

  it('aligns TouchableHighlightProps underlayColor with mapped IColorValue', () => {
    const ported = portSource(
      'angular-touchable-highlight-color',
      {
        'index.tsx': `
          import React, { Component } from 'react';
          import type {
            ColorValue,
            TouchableHighlightProps as RNTouchableHighlightProps,
          } from 'react-native';

          interface State {
            extraUnderlayStyle: null | {
              backgroundColor?: ColorValue | undefined;
            };
          }

          export type TouchableHighlightProps = RNTouchableHighlightProps;

          export default class TouchableHighlight extends Component<
            TouchableHighlightProps,
            State
          > {
            state: State = { extraUnderlayStyle: null };
            showUnderlay = () => {
              this.setState({
                extraUnderlayStyle: {
                  backgroundColor: this.props.underlayColor,
                },
              });
            };
            render() {
              return null;
            }
          }
        `,
      },
      PORT_TARGET.angular,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.angular)).toEqual([]);
  });
});
