import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

it('accepts an adapter press handler only for a prop forwarded to a host tag', () => {
  const port = portSource(
    'react-press-forward',
    {
      'index.tsx': `
      import type { PropsWithChildren } from 'react';
      import { TouchableNativeFeedback, View, type GestureResponderEvent as Touch } from 'react-native';
      type Props = { onPress: (event: Touch, previous?: Touch) => void };
      export const action: Props = { onPress: (_, previous) => previous?.nativeEvent.touches.length };
      type Other = { onPress: (event: Touch) => void };
      export function Button({ onPress: press, children }: PropsWithChildren<Props>) {
        return <TouchableNativeFeedback onPress={press}><View>{children}</View></TouchableNativeFeedback>;
      }
      export const read = (props: Other) => props.onPress;
      export const probe: Other = { onPress: event => event.nativeEvent.touches.length };`,
    },
    PORT_TARGET.react,
  );
  expect(typecheckPort(port.outDir, PORT_TARGET.react)).toEqual([]);
});

it.each([PORT_TARGET.vueTsx, PORT_TARGET.solid, PORT_TARGET.vueSfc])(
  'retargets forwarded host onPress event type in %s while keeping other callbacks and foreign types',
  target => {
    const port = portSource(
      `press-forward-${target}`,
      {
        'index.tsx': `
        import type { PropsWithChildren } from 'react';
        import { TouchableNativeFeedback, View, type GestureResponderEvent as Touch } from 'react-native';
        type ButtonProps = {
          onPress: (event: Touch) => void;
          onOtherCallback?: (event: Touch) => void;
        };
        type UnforwardedProps = { onPress: (event: Touch) => void };
        export function Button({ onPress: press, children }: PropsWithChildren<ButtonProps>) {
          return <TouchableNativeFeedback onPress={press}><View>{children}</View></TouchableNativeFeedback>;
        }
        export const readOther = (props: ButtonProps) => props.onOtherCallback;
        export const probeOther: UnforwardedProps = {
          onPress: event => event.nativeEvent.touches.length,
        };`,
      },
      target,
    );

    expect(statusOf(port, 'Button')).toBe('ported');
    const code = readFileSync(
      join(
        port.outDir,
        target === PORT_TARGET.vueSfc ? 'index.ts' : 'index.tsx',
      ),
      'utf8',
    );
    expect(code).toMatch(
      /onPress: \(event: import\(['"]@symbiote-native\/engine['"]\)\.ISymbioteEvent\) => void/,
    );
    expect(code).toMatch(/onOtherCallback\?: \(event: Touch\) => void/);
    expect(code).toMatch(
      /type UnforwardedProps = \{\s*onPress: \(event: Touch\) => void;/,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it('leaves foreign press event types untouched in non-React targets', () => {
  const port = portSource(
    'press-foreign-event',
    {
      'index.tsx': `
      import type { PropsWithChildren } from 'react';
      import { View } from 'react-native';
      type ForeignEvent = { nativeEvent: { custom: number } };
      type ForeignProps = { onPress: (event: ForeignEvent) => void };
      export function Panel({ onPress, children }: PropsWithChildren<ForeignProps>) {
        return <View onStartShouldSetResponder={() => Boolean(onPress)}>{children}</View>;
      }`,
    },
    PORT_TARGET.vueTsx,
  );
  const code = readFileSync(join(port.outDir, 'index.tsx'), 'utf8');
  expect(code).toContain('ForeignEvent');
  expect(code).not.toContain('ISymbioteEvent');
});

it.each([PORT_TARGET.vueSfc, PORT_TARGET.svelte])(
  'keeps GestureResponderEvent annotation on local press callback in %s',
  target => {
    const port = portSource(
      `press-callback-event-${target}`,
      {
        'index.tsx': `
        import { useCallback } from 'react';
        import { View, type GestureResponderEvent } from 'react-native';
        type Props = { onPress?: (event: GestureResponderEvent) => void };
        export function Done({ onPress }: Props) {
          const onPressDone = useCallback((event: GestureResponderEvent) => {
            onPress?.(event);
            if (!event.isDefaultPrevented()) {
              return;
            }
          }, [onPress]);
          return <View onStartShouldSetResponder={() => Boolean(onPressDone)} />;
        }`,
      },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each([PORT_TARGET.react, PORT_TARGET.vueSfc])(
  'propagates retargeted onPress event type across wrapper components and prop types in %s',
  target => {
    const port = portSource(
      `press-wrapper-chain-${target}`,
      {
        'Button.tsx': `
      import type { PropsWithChildren } from 'react';
      import { Platform, TouchableNativeFeedback, TouchableOpacity, type GestureResponderEvent } from 'react-native';
      type ButtonProps = { onPress: (event: GestureResponderEvent) => void };
      const ButtonIOS = ({ onPress, children }: PropsWithChildren<ButtonProps>) => (
        <TouchableOpacity onPress={onPress}>{children}</TouchableOpacity>
      );
      const ButtonAndroid = ({ onPress, children }: PropsWithChildren<ButtonProps>) => (
        <TouchableNativeFeedback onPress={onPress}>{children}</TouchableNativeFeedback>
      );
      export default Platform.select({ android: ButtonAndroid, default: ButtonIOS });`,
        'types.ts': `
      import type { ReactNode } from 'react';
      import type { GestureResponderEvent } from 'react-native';
      import type Button from './Button';
      export type ButtonSubProps = {
        children?: ReactNode;
        onPress?: (event: GestureResponderEvent) => void;
        button?: typeof Button;
        icon?: unknown;
      };`,
        'Done.tsx': `
      import React, { useCallback, type ReactNode } from 'react';
      import type { GestureResponderEvent } from 'react-native';
      import Button from './Button';
      import type { ButtonSubProps } from './types';
      const Done: React.FC<Omit<ButtonSubProps, 'icon'> & { text?: ReactNode }> = ({
        children,
        onPress,
        text,
        button: ButtonContainer = Button,
      }) => {
        const onPressDone = useCallback((event: GestureResponderEvent) => {
          onPress?.(event);
          if (!event.isDefaultPrevented()) {
            return;
          }
        }, [onPress]);
        return <ButtonContainer onPress={onPressDone}>{children ?? text}</ButtonContainer>;
      };
      export default Done;`,
        'index.tsx': `
      import React from 'react';
      import type { GestureResponderEvent } from 'react-native';
      import Done from './Done';
      export type ToolbarProps = {
        onDoneCallback?: (event: GestureResponderEvent) => void;
      };
      export function Toolbar({ onDoneCallback }: ToolbarProps) {
        return <Done onPress={onDoneCallback} />;
      }
      export function countTouches(event: GestureResponderEvent): number {
        return event.nativeEvent.touches.length;
      }`,
      },
      target,
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
    const code = readFileSync(join(port.outDir, port.entryOut), 'utf8');
    expect(code).toContain('countTouches(event: GestureResponderEvent)');
  },
);
