import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import '../../slow-compile.fixture';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const source = [
  "import type { PropsWithChildren, ReactNode } from 'react';",
  "import { View } from 'react-native';",
  'export function usePages({ children }: IHookOptions) { return children; }',
  'export type IHookOptions = { children: ReactNode };',
  'export type IWrappedOptions = PropsWithChildren<{ path: string }>;',
  'export const useNestedPages = (options: IWrappedOptions) => options.children;',
  'export type IHostProps = { id: string; children?: ReactNode };',
  'export function Host({ id, children }: IHostProps) {',
  '  return <View testID={id}>{children}</View>;',
  '}',
].join('\n');

it.each([PORT_TARGET.vueSfc, PORT_TARGET.vueTsx])(
  'keeps children in hook inputs while components take a slot in %s',
  target => {
    const port = portSource(
      `hook-child-input-${target}`,
      { 'index.tsx': source },
      target,
    );
    const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
    const code = readFileSync(join(port.outDir, entry), 'utf8');

    expect(typecheckPort(port.outDir, target)).toEqual([]);
    expect(code).toMatch(/export type IHookOptions = \{\s*children:/);
    expect(code).toMatch(/export type IHostProps = \{\s*id: string;?\s*\}/);
  },
);

const statusOf = (
  port: ReturnType<typeof portSource>,
  name: string,
): string => {
  const entry = port.entries.find(item => item.name === name);
  return entry?.status === 'refused'
    ? entry.reason
    : (entry?.status ?? 'missing');
};

const keyboardHooks = `
  import { useState } from 'react';
  export function useKeyboardHandler(
    handler: Record<string, (e: { height: number }) => void>,
    deps?: unknown[],
  ): void {
    const [count] = useState(deps?.length ?? 0);
    void handler;
    void count;
  }
`;

it.each([PORT_TARGET.vueSfc, PORT_TARGET.solid, PORT_TARGET.angular])(
  'ports hoisted destructured hook result passed into another hook in %s without duplicating invocation',
  target => {
    const port = portSource(
      `hoisted-hook-destructure-${target}`,
      {
        'src/hooks.ts': keyboardHooks,
        'src/useScrollState.ts': `
          import { useState } from 'react';
          export default function useScrollState(_ref: unknown, initial = 0) {
            const [offset] = useState(initial);
            const [layout] = useState({ height: 0 });
            const [size] = useState({ height: 0 });
            return {
              layout: { value: layout },
              size: { value: size },
              offset: { value: offset },
            };
          }
        `,
        'src/useChatKeyboard.ts': `
          import { useKeyboardHandler } from './hooks';
          import useScrollState from './useScrollState';
          export function useChatKeyboard(ref: unknown, initial?: number) {
            const {
              layout,
              size,
              offset: scroll,
            } = useScrollState(ref, initial);
            useKeyboardHandler(
              {
                onStart: () => {
                  void (scroll.value + layout.value.height + size.value.height);
                },
              },
              [initial],
            );
            return { scroll, layout, size };
          }
        `,
        'index.ts': `
          import { useState } from 'react';
          import { useKeyboardHandler } from './src/hooks';
          export { useChatKeyboard } from './src/useChatKeyboard';
          export function useTrigger(): void {
            const [flag] = useState(false);
            useKeyboardHandler({ onStart: () => { void flag; } }, [flag]);
          }
        `,
      },
      target,
    );

    const emittedName =
      target === PORT_TARGET.angular ? 'injectChatKeyboard' : 'useChatKeyboard';
    expect(statusOf(port, 'useChatKeyboard')).toBe('ported');
    const code = readFileSync(
      join(port.outDir, 'src/useChatKeyboard.ts'),
      'utf8',
    );
    expect(code.match(/\buseScrollState\(/g)).toHaveLength(1);
    const readExpr =
      target === PORT_TARGET.vueSfc
        ? /_useScrollState\.value\.offset/
        : /_useScrollState\(\)\.offset/;
    expect(code.match(/\b(?:use|inject)KeyboardHandler\(/g)).toHaveLength(1);
    expect(code).toMatch(readExpr);
    expect(code).toContain(emittedName);
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each([PORT_TARGET.solid, PORT_TARGET.angular])(
  'ports upstream keyboard-controller useChatKeyboard/index.ios.ts in %s',
  target => {
    const upstreamPath = fileURLToPath(
      new URL(
        '../../../node_modules/react-native-keyboard-controller/src/components/KeyboardChatScrollView/useChatKeyboard/index.ios.ts',
        import.meta.url,
      ),
    );
    if (!existsSync(upstreamPath)) return;

    const port = portSource(
      `use-chat-keyboard-ios-${target}`,
      {
        'src/hooks.ts': keyboardHooks,
        'src/components/hooks/useScrollState.ts': `
          import { useSharedValue } from 'react-native-reanimated';
          export default function useScrollState(_ref: unknown, _initial?: number) {
            return {
              layout: useSharedValue({ height: 0 }),
              size: useSharedValue({ height: 0 }),
              offset: useSharedValue(0),
              onLayout: () => {},
              onContentSizeChange: () => {},
            };
          }
        `,
        'src/components/KeyboardChatScrollView/useChatKeyboard/helpers.ts': `
          export const computeIOSContentOffset = (..._args: unknown[]) => 0;
          export const getEffectiveHeight = (..._args: unknown[]) => 0;
          export const getScrollEffective = (..._args: unknown[]) => 0;
          export const getVisibleMinimumPaddingFraction = (..._args: unknown[]) => 0;
          export const isScrollAtEnd = (..._args: unknown[]) => false;
          export const shouldShiftContent = (..._args: unknown[]) => false;
        `,
        'src/components/KeyboardChatScrollView/useChatKeyboard/types.ts': `
          export type UseChatKeyboardOptions = {
            inverted: boolean;
            keyboardLiftBehavior: 'always' | 'whenAtEnd' | 'persistent' | 'never';
            freeze: { value: boolean };
            offset: number;
            blankSpace: { value: number };
            extraContentPadding: { value: number };
            initialContentOffsetY?: number;
          };
          export type UseChatKeyboardReturn = Record<string, unknown>;
        `,
        'src/components/KeyboardChatScrollView/useChatKeyboard/index.ios.ts':
          readFileSync(upstreamPath, 'utf8'),
        'index.ts': `
          import { useState } from 'react';
          import { useKeyboardHandler } from './src/hooks';
          export { useChatKeyboard } from './src/components/KeyboardChatScrollView/useChatKeyboard/index.ios';
          export function useTrigger(): void {
            const [flag] = useState(false);
            useKeyboardHandler({ onStart: () => { void flag; } }, [flag]);
          }
        `,
      },
      target,
    );

    expect(statusOf(port, 'useChatKeyboard')).toBe('ported');
    const code = readFileSync(
      join(
        port.outDir,
        'src/components/KeyboardChatScrollView/useChatKeyboard/index.ios.ts',
      ),
      'utf8',
    );
    expect(code.match(/\buseScrollState\(/g)).toHaveLength(1);
    expect(code).toMatch(/_useScrollState\(\)\.offset/);
  },
);

it.each([PORT_TARGET.solid, PORT_TARGET.angular])(
  'still refuses unbound non-uid calls in destructured hook arguments in %s',
  target => {
    const port = portSource(
      `unbound-destructure-refusal-${target}`,
      {
        'index.ts': `
          import { useState } from 'react';
          declare function makeOptions(): { scroll: number };
          export function useInner(value: number): number {
            return value + 1;
          }
          export function useOuter(): number {
            const { scroll } = makeOptions();
            return useInner(scroll);
          }
          export function useTrigger(): number {
            const [n] = useState(0);
            return useInner(n);
          }
        `,
      },
      target,
    );

    expect(statusOf(port, 'useOuter')).toBe(
      'hook argument scroll is taken from a shape with no rule',
    );
  },
);
