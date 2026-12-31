import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const NON_REACT_TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
] as const;

const ALL_NON_REACT_TARGETS = [
  ...NON_REACT_TARGETS,
  PORT_TARGET.angular,
] as const;

describe('cross-target gesture-handler shared fixes', () => {
  it.each(NON_REACT_TARGETS)(
    'retypes ambient React.Component in types file to PortedComponent in %s',
    target => {
      const ported = portSource(
        `gh-ambient-component-types/${target}`,
        {
          'index.ts':
            "export { useViewRefHandler } from './useViewRefHandler';",
          'types.ts': `
            export interface GestureDetectorState {
              viewRef: React.Component | null;
            }
          `,
          'useViewRefHandler.ts': `
            import type React from 'react';
            import { useCallback } from 'react';
            import type { GestureDetectorState } from './types';

            export function useViewRefHandler(state: GestureDetectorState) {
              return useCallback(
                (ref: React.Component | null) => {
                  if (ref === null) return;
                  state.viewRef = ref;
                },
                [state],
              );
            }
          `,
        },
        target,
      );
      const typesCode = readFileSync(join(ported.outDir, 'types.ts'), 'utf8');
      expect(typesCode).toContain('PortedComponent | null');
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it.each(NON_REACT_TARGETS)(
    'omits adapter press keys when an interface extends Omit<ViewProps, ...> in %s',
    target => {
      const ported = portSource(
        `gh-pressable-omit-view-props/${target}`,
        {
          'index.ts':
            "export type { CommonPressableProps } from './PressableProps';",
          'PressableProps.tsx': `
            import type { ViewProps } from 'react-native';

            export type PressableEvent = { nativeEvent: { target: number } };

            export interface CommonPressableProps
              extends Omit<ViewProps, 'children' | 'style' | 'hitSlop'> {
              onPress?: ((event: PressableEvent) => void) | null | undefined;
            }
          `,
        },
        target,
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it.each(NON_REACT_TARGETS)(
    'projects imported ViewProps so derived button props can redeclare onPress in %s',
    target => {
      const ported = portSource(
        `gh-button-props-onpress/${target}`,
        {
          'index.ts':
            "export type { BaseButtonProps } from './GestureButtonsProps';",
          'GestureHandlerButton.ts': `
            import type { ViewProps } from 'react-native';

            export interface ButtonProps extends ViewProps {
              enabled?: boolean;
            }
          `,
          'GestureButtonsProps.ts': `
            import type { ButtonProps } from './GestureHandlerButton';

            export interface RawButtonProps extends Omit<ButtonProps, 'enabled'> {}

            export interface BaseButtonProps extends RawButtonProps {
              onPress?: ((pointerInside: boolean) => void) | undefined;
            }
          `,
        },
        target,
      );
      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it.each(ALL_NON_REACT_TARGETS)(
    'retypes ambient interface extends React.Component without duplicating PortedComponent in %s',
    target => {
      const ported = portSource(
        `gh-mount-registry/${target}`,
        {
          'package.json': JSON.stringify({ name: 'gh-mount-registry-pkg' }),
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
        target,
      );
      const code = readFileSync(
        join(ported.outDir, 'mountRegistry.ts'),
        'utf8',
      );
      expect(code).toContain('extends PortedComponent');
      const errors = typecheckPort(ported.outDir, target);
      expect(errors.filter(e => e.startsWith('mountRegistry.ts:'))).toEqual([]);
    },
  );

  it.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte] as const)(
    'preserves ReturnType<typeof setTimeout> | undefined ref annotations in %s',
    target => {
      const ported = portSource(
        `gh-timeout-ref/${target}`,
        {
          'index.ts': "export { TimerButton } from './TimerButton';",
          'TimerButton.tsx': `
            import React, { useRef } from 'react';
            import { View } from 'react-native';

            export function TimerButton({ delay = 500 }: { delay?: number }) {
              const timeoutRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
              const start = () => {
                timeoutRef.current = setTimeout(() => {}, delay);
              };
              const stop = () => {
                if (timeoutRef.current !== undefined) {
                  clearTimeout(timeoutRef.current);
                }
              };
              return <View onTouchStart={start} onTouchEnd={stop} />;
            }
          `,
        },
        target,
      );
      const errors = typecheckPort(ported.outDir, target);
      expect(errors).toEqual([]);
    },
  );
});
