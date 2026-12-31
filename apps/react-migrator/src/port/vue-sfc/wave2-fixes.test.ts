import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../../oracle/typecheck.ts';
import { portSource } from '../rules-harness.ts';
import { PORT_TARGET } from '../targets.ts';

describe('vue-sfc wave2 root-cause fixes', () => {
  it('types a generic SFC caller when props are declared as an untyped union', () => {
    const port = portSource(
      'vue-sfc-generic-union-props',
      {
        'index.ts': `export { Detector } from './Detector'; export { Caller } from './Caller';`,
        'Detector.tsx': `
          import { View } from 'react-native';
          type FirstProps = { gesture: { tag: number } };
          type SecondProps = { gesture: { name: string } };
          export function Detector<TConfig>({ gesture }: FirstProps | SecondProps) {
            return <View testID={String(gesture)} />;
          }
        `,
        'Caller.tsx': `
          import { Detector } from './Detector';
          export function Caller() {
            return <Detector gesture={{ tag: 1 }} />;
          }
        `,
      },
      PORT_TARGET.vueSfc,
    );

    expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  });

  it('keeps the element type argument from ReactElement<unknown, T> when reading .type', () => {
    const port = portSource(
      'vue-sfc-react-element-type-arg',
      {
        'index.ts': `export { getChildName } from './name';`,
        'name.ts': `
          import type { ComponentType, ReactElement } from 'react';
          export function getChildName(child: unknown): string {
            const { type } = child as ReactElement<unknown, string | ComponentType<unknown>>;
            return typeof type === 'string'
              ? type
              : (type.displayName ?? type.name ?? 'Unknown');
          }
        `,
      },
      PORT_TARGET.vueSfc,
    );

    expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  });

  it('keeps callable and object ref semantics for (child as ReactElement).props.ref', () => {
    const port = portSource(
      'vue-sfc-react-element-props-ref',
      {
        'index.ts': `export { assignRef } from './forwardRef';`,
        'forwardRef.ts': `
          import type { ReactElement } from 'react';
          export function assignRef(child: unknown, node: unknown): void {
            // @ts-ignore React 19 exposes ref on props
            const ref = (child as ReactElement).props.ref;
            if (!ref) return;
            if (typeof ref === 'function') {
              ref(node);
            } else {
              ref.current = node;
            }
          }
        `,
      },
      PORT_TARGET.vueSfc,
    );

    expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  });

  it('retypes PropsWithChildren inside forwardRef type arguments', () => {
    const port = portSource(
      'vue-sfc-retype-forward-ref',
      {
        'index.ts': `export { Sticky } from './Sticky';`,
        'Sticky.tsx': `
          import React, { forwardRef } from 'react';
          import { View } from 'react-native';
          type StickyProps = { offset?: number };
          export const Sticky = forwardRef<View, React.PropsWithChildren<StickyProps>>(
            ({ offset = 0, children }, ref) => (
              <View ref={ref} testID={String(offset)}>
                {children}
              </View>
            ),
          );
        `,
      },
      PORT_TARGET.vueSfc,
    );

    const code = readFileSync(join(port.outDir, 'Sticky.vue'), 'utf8');
    expect(code).not.toContain('PropsWithChildren');
  });

  it('retypes ReactNode inside React.FC type arguments', () => {
    const port = portSource(
      'vue-sfc-retype-fc',
      {
        'index.ts': `export { Done } from './Done';`,
        'Done.tsx': `
          import React from 'react';
          import type { ReactNode } from 'react';
          import { Text } from 'react-native';
          export const Done: React.FC<{ text?: ReactNode }> = ({ text }) => (
            <Text>{text ?? 'Done'}</Text>
          );
        `,
      },
      PORT_TARGET.vueSfc,
    );

    const code = readFileSync(join(port.outDir, 'Done.vue'), 'utf8');
    expect(code).not.toContain('ReactNode');
  });

  it('skips RefAttributes while retyping PropsWithChildren on ForwardRefExoticComponent', () => {
    const port = portSource(
      'vue-sfc-forward-ref-exotic-component',
      {
        'index.ts': `export { Chat } from './Chat';`,
        'Chat.tsx': `
          import React, { forwardRef } from 'react';
          import { View } from 'react-native';
          type ChatProps = { offset?: number };
          type ChatRef = View;
          export const Chat: React.ForwardRefExoticComponent<
            React.PropsWithChildren<ChatProps> & React.RefAttributes<ChatRef>
          > = forwardRef<ChatRef, ChatProps>(({ offset = 0, children }, ref) => (
            <View ref={ref} testID={String(offset)}>
              {children}
            </View>
          ));
        `,
      },
      PORT_TARGET.vueSfc,
    );

    const code = readFileSync(join(port.outDir, 'Chat.vue'), 'utf8');
    expect(code).not.toContain('PropsWithChildren');
  });

  it('carries imported generic interface prop types instead of widening props to unknown', () => {
    const port = portSource(
      'vue-sfc-imported-generic-props',
      {
        'index.ts': `export { Detector } from './Detector';`,
        'common.ts': `
          export interface CommonProps {
            touchAction?: string;
            userSelect?: string;
          }
          export interface Gesture<TConfig, THandlerData, TExtended extends THandlerData> {
            config: { enabled: boolean; extra?: TConfig };
            detectorCallbacks: { handle: (data: TExtended) => void };
          }
          export interface DetectorProps<TConfig, THandlerData, TExtended extends THandlerData>
            extends CommonProps {
            gesture: Gesture<TConfig, THandlerData, TExtended>;
          }
        `,
        'Detector.tsx': `
          import { View } from 'react-native';
          import type { DetectorProps } from './common';
          export function Detector<
            TConfig,
            THandlerData,
            TExtended extends THandlerData,
          >({
            gesture,
            touchAction,
            userSelect,
          }: DetectorProps<TConfig, THandlerData, TExtended>) {
            const enabled = gesture.config.enabled;
            const handle = gesture.detectorCallbacks.handle;
            return (
              <View
                testID={String(enabled)}
                aria-label={touchAction ?? userSelect}
                onLayout={() => handle({} as TExtended)}
              />
            );
          }
        `,
      },
      PORT_TARGET.vueSfc,
    );

    const code = readFileSync(join(port.outDir, 'Detector.vue'), 'utf8');
    expect(code).toContain(
      'defineProps<DetectorProps<TConfig, THandlerData, TExtended>>',
    );
    expect(code).not.toContain('gesture?: unknown');
    expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  });

  it('keeps extra properties assigned to a host ref box typechecked', () => {
    const port = portSource(
      'vue-sfc-ref-box-extra-prop',
      {
        'index.ts': `export { Detector } from './Detector';`,
        'Detector.tsx': `
          import { useEffect, useRef } from 'react';
          import { View, findNodeHandle } from 'react-native';
          export function Detector() {
            const viewRef = useRef<any>(null);
            useEffect(() => {
              const nativeTag = findNodeHandle(viewRef.current) ?? -1;
              // @ts-expect-error Reanimated expects __nativeTag on the ref
              viewRef.__nativeTag = nativeTag;
            }, []);
            return <View ref={viewRef} />;
          }
        `,
      },
      PORT_TARGET.vueSfc,
    );

    expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  });

  it('allows template ref strings on keptElement components that declare a ref prop', () => {
    const port = portSource(
      'vue-sfc-kept-element-template-ref',
      {
        'index.ts': `export { Holder } from './Holder';`,
        'Wrap.tsx': `
          import React, { useCallback, type PropsWithChildren, type Ref } from 'react';
          type WrapProps = PropsWithChildren<{ ref?: Ref<unknown> }>;
          export const Wrap: React.FunctionComponent<WrapProps> = ({ ref, children }) => {
            let child: any;
            try { child = React.Children.only(children); }
            catch { throw new Error('one element required'); }
            const childRef = child.props.ref as Ref<unknown> | undefined;
            const attach = useCallback((node: unknown) => {
              if (typeof childRef === 'function') childRef(node);
              else if (childRef) childRef.current = node;
              if (typeof ref === 'function') ref(node);
              else if (ref) ref.current = node;
            }, [childRef, ref]);
            return React.cloneElement(child, { collapsable: false, ref: attach }, child.props.children);
          };
        `,
        'Holder.tsx': `
          import { View } from 'react-native';
          import { Wrap } from './Wrap';
          export function Holder({ handleRef }: { handleRef?: (node: unknown) => void }) {
            return (
              <Wrap ref={handleRef}>
                <View />
              </Wrap>
            );
          }
        `,
      },
      PORT_TARGET.vueSfc,
    );

    expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  });

  it('preserves comments and TypeScript directives in the SFC setup body', () => {
    const port = portSource(
      'vue-sfc-setup-comments',
      {
        'index.ts': `export { FlatList } from './FlatList';`,
        'FlatList.tsx': `
          import React, { useState } from 'react';
          import { FlatList as RNFlatList, ScrollView } from 'react-native';
          const NativeWrapperProps = new Set<string>(['enabled']);
          type Props = { data: string[]; refreshControl?: React.ReactElement | null };
          export function FlatList(props: Props) {
            const { refreshControl, data, ...rest } = props;
            const [scrollGesture, setScrollGesture] = useState<{ handlerTag: number } | null>(null);
            const flatListProps = {};
            const scrollViewProps = {};
            for (const [propName, value] of Object.entries(rest)) {
              // @ts-ignore https://github.com/microsoft/TypeScript/issues/26255
              if (NativeWrapperProps.has(propName)) {
                scrollViewProps[propName] = value;
              } else {
                flatListProps[propName] = value;
              }
            }
            // @ts-ignore numeric key lookup is suppressed upstream
            NativeWrapperProps.has(1);
            /** Track the active scroll gesture handler tag. */
            const updateGesture = (gesture: { handlerTag: number }) => {
              if (!scrollGesture || scrollGesture.handlerTag !== gesture.handlerTag) {
                setScrollGesture(gesture);
              }
            };
            return (
              <RNFlatList
                data={data}
                {...flatListProps}
                renderScrollComponent={(scrollProps: object) => (
                  <ScrollView {...scrollProps} {...scrollViewProps} onScroll={() => updateGesture({ handlerTag: 1 })} />
                )}
                refreshControl={refreshControl ?? undefined}
              />
            );
          }
        `,
      },
      PORT_TARGET.vueSfc,
    );

    const code = readFileSync(join(port.outDir, 'FlatList.vue'), 'utf8');
    expect(code).toContain(
      '/** Track the active scroll gesture handler tag. */',
    );
    expect(code).toContain(
      '// @ts-ignore https://github.com/microsoft/TypeScript/issues/26255',
    );
    expect(code).toContain(
      '// @ts-ignore numeric key lookup is suppressed upstream',
    );
    expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  });

  it('passes reconstructed props to a function taking a weak type', () => {
    const port = portSource(
      'vue-sfc-weak-type-props',
      {
        'index.ts': `export { BaseButton } from './BaseButton';`,
        'utils.ts': `
          type TVProps = { focusable?: boolean | undefined; isTVSelectable?: boolean | undefined };
          export function getTVProps(props: TVProps): TVProps {
            return { isTVSelectable: props.focusable ?? props.isTVSelectable ?? true };
          }
        `,
        'types.ts': `
          import type { getTVProps } from './utils';
          type TVProps = Parameters<typeof getTVProps>[0];
          export type BaseButtonProps = TVProps & {
            delayLongPress?: number;
            onLongPress?: () => void;
            onPress?: () => void;
            onBegin?: (inside: boolean) => void;
            onFinalize?: (inside: boolean) => void;
          };
        `,
        'RawButton.tsx': `
          import { View } from 'react-native';
          type RawButtonProps = {
            [key: string]: unknown;
            onBegin?: (inside: boolean) => void;
            onFinalize?: (inside: boolean) => void;
          };
          export function RawButton(props: RawButtonProps) {
            return <View testID={String(props.onBegin !== undefined)} />;
          }
        `,
        'BaseButton.tsx': `
          import { getTVProps } from './utils';
          import { RawButton } from './RawButton';
          import type { BaseButtonProps } from './types';
          export function BaseButton(props: BaseButtonProps) {
            const delayLongPress = props.delayLongPress ?? 600;
            const { onLongPress, onPress, ...rest } = props;
            const onBegin = (inside: boolean) => {
              if (inside) props.onBegin?.(inside);
            };
            const onFinalize = (inside: boolean) => {
              props.onFinalize?.(inside);
              onLongPress?.();
            };
            const tvProps = getTVProps(rest);
            return (
              <RawButton
                {...rest}
                {...tvProps}
                delayLongPress={delayLongPress}
                onBegin={onBegin}
                onFinalize={onFinalize}
              />
            );
          }
        `,
      },
      PORT_TARGET.vueSfc,
    );

    expect(typecheckPort(port.outDir, PORT_TARGET.vueSfc)).toEqual([]);
  });

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'lowers hosts wrapped by a legacy imperative-handle factory in %s',
    target => {
      const port = portSource(
        `legacy-wrapper-host/${target}`,
        {
          'wrap.tsx': `
            import React from 'react';
            import { View } from 'react-native';
            const Detector = ({ children }: React.PropsWithChildren) => <View>{children}</View>;
            export default function wrap<P>(Content: React.ComponentType<P>) {
              const Wrapper = (props: P & {ref?: React.Ref<unknown>}) => {
                const { ...childProps } = props;
                const child = React.useRef<React.ComponentType<P>>(null);
                const detector = React.useRef<React.ComponentType<P>>(null);
                React.useImperativeHandle(props.ref, () => {
                  if (child.current && detector.current) return child.current;
                  return null;
                }, [child, detector]);
                return <Detector ref={detector}><Content {...childProps} ref={child} /></Detector>;
              };
              return Wrapper;
            }
          `,
          'index.ts': `
            import { RefreshControl } from 'react-native';
            import wrap from './wrap';
            export const LegacyRefreshControl = wrap(RefreshControl);
          `,
        },
        target,
      );

      const code = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
      expect(code).toContain('wrap("refresh-control")');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    },
  );

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
    'lowers React Native hosts wrapped by an imperative-handle wrapper in %s',
    target => {
      const port = portSource(
        `legacy-rn-wrapper-hosts/${target}`,
        {
          'wrap.tsx': `
            import React from 'react';
            import { View } from 'react-native';
            const Detector = ({ children }: React.PropsWithChildren) => <View>{children}</View>;
            export default function createNativeWrapper<P>(
              Content: React.ComponentType<P>,
              config: Readonly<{ enabled?: boolean }> = {},
            ) {
              const Wrapper = (props: P & { ref?: React.Ref<unknown>; enabled?: boolean }) => {
                const { enabled, ...childProps } = props;
                const child = React.useRef<{ handlerTag?: number } | null>(null);
                const detector = React.useRef<{ handlerTag?: number } | null>(null);
                React.useImperativeHandle(
                  props.ref,
                  () => {
                    const node = detector.current;
                    if (child.current && node) {
                      child.current.handlerTag = node.handlerTag;
                      return child.current;
                    }
                    return null;
                  },
                  [child, detector],
                );
                return (
                  <Detector enabled={enabled} ref={detector}>
                    <Content {...childProps} ref={child} />
                  </Detector>
                );
              };
              return Wrapper;
            }
          `,
          'index.ts': `
            import {
              RefreshControl as RNRefreshControl,
              ScrollView as RNScrollView,
              Switch as RNSwitch,
              TextInput as RNTextInput,
            } from 'react-native';
            import createNativeWrapper from './wrap';
            export const LegacyRefreshControl = createNativeWrapper(RNRefreshControl, { enabled: true });
            export const LegacyScrollView = createNativeWrapper(RNScrollView);
            export const LegacySwitch = createNativeWrapper(RNSwitch);
            export const LegacyTextInput = createNativeWrapper(RNTextInput);
          `,
        },
        target,
      );

      const code = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
      expect(code).toContain('"refresh-control"');
      expect(code).toContain('"scroll-view"');
      expect(code).not.toMatch(/RefreshControl\s+as\s+RNRefreshControl\s*\}/);
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    },
  );

  it('does not treat a custom imperative handle as a host ref forwarding wrapper', () => {
    const port = portSource(
      'legacy-custom-handle-no-host-lowering',
      {
        'wrap.tsx': `
          import React from 'react';
          import { View } from 'react-native';
          const Detector = ({ children }: React.PropsWithChildren) => <View>{children}</View>;
          export default function wrap<P>(Content: React.ComponentType<P>) {
            const Wrapper = (props: P & { ref?: React.Ref<{ ping(): void }> }) => {
              const { ...childProps } = props;
              const child = React.useRef<unknown>(null);
              const detector = React.useRef<unknown>(null);
              React.useImperativeHandle(props.ref, () => ({
                ping: () => {
                  if (child.current && detector.current) return;
                },
              }), [child, detector]);
              return <Detector ref={detector}><Content {...childProps} ref={child} /></Detector>;
            };
            return Wrapper;
          }
        `,
        'index.ts': `
          import { RefreshControl } from 'react-native';
          import wrap from './wrap';
          export const Wrapped = wrap(RefreshControl);
        `,
      },
      PORT_TARGET.vueSfc,
    );

    const code = readFileSync(join(port.outDir, 'index.ts'), 'utf8');
    expect(code).not.toContain('wrap("refresh-control")');
    expect(code).toContain('RefreshControl');
  });
});
