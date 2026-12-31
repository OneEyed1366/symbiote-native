import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';
import type { IPortTarget } from './targets';

const ADAPTER_TARGETS: ReadonlyArray<[IPortTarget, string]> = [
  [PORT_TARGET.vueSfc, '@symbiote-native/reanimated/vue'],
  [PORT_TARGET.vueTsx, '@symbiote-native/reanimated/vue'],
  [PORT_TARGET.solid, '@symbiote-native/reanimated/solid'],
  [PORT_TARGET.svelte, '@symbiote-native/reanimated/svelte'],
  [PORT_TARGET.angular, '@symbiote-native/reanimated/angular'],
];

const SCROLL_STATE_MODULE = `
import { useSharedValue } from 'react-native-reanimated';
import type { AnimatedRef } from 'react-native-reanimated';
import type Reanimated from 'react-native-reanimated';

export default function useScrollState(
  ref: AnimatedRef<Reanimated.ScrollView>,
  initialOffset = 0,
) {
  const offset = useSharedValue(initialOffset);
  const tag = ref.getTag?.() ?? null;
  const unobserve = ref.observe(() => undefined);
  return { offset, current: ref.current, tag, unobserve };
}
`;

const CHAT_KEYBOARD_MODULE = `
import useScrollState from './useScrollState';
import type { AnimatedRef, SharedValue } from 'react-native-reanimated';
import type Reanimated from 'react-native-reanimated';

export function useChatKeyboard(
  scrollViewRef: AnimatedRef<Reanimated.ScrollView>,
  padding: SharedValue<number>,
) {
  const state = useScrollState(scrollViewRef, padding.value);
  return { state, node: scrollViewRef.current };
}
`;

const CALLER_MODULE = `
import { useAnimatedRef, useSharedValue } from 'react-native-reanimated';
import type Reanimated from 'react-native-reanimated';
import { useChatKeyboard } from './useChatKeyboard';

export function useChatPanel() {
  const scrollViewRef = useAnimatedRef<Reanimated.ScrollView>();
  const padding = useSharedValue(0);
  return useChatKeyboard(scrollViewRef, padding);
}
`;

describe('adapter-owned AnimatedRef type lowering', () => {
  it.each(ADAPTER_TARGETS)(
    'lowers AnimatedRef<Reanimated.ScrollView> for useScrollState and useChatKeyboard in %s',
    (target, adapterPackage) => {
      const ported = portSource(
        `animated-ref-type/${target}`,
        {
          'useScrollState.ts': SCROLL_STATE_MODULE,
          'useChatKeyboard.ts': CHAT_KEYBOARD_MODULE,
          'index.ts': CALLER_MODULE,
        },
        target,
      );

      expect(statusOf(ported, 'useScrollState')).toBe('ported');
      expect(statusOf(ported, 'useChatKeyboard')).toBe('ported');
      expect(statusOf(ported, 'useChatPanel')).toBe('ported');

      const scrollStateCode = readFileSync(
        join(ported.outDir, 'useScrollState.ts'),
        'utf8',
      );
      expect(scrollStateCode).not.toMatch(
        /import type \{[^}]*AnimatedRef[^}]*\} from ['"]react-native-reanimated['"]/,
      );
      expect(scrollStateCode).toContain(adapterPackage);

      const chatKeyboardCode = readFileSync(
        join(ported.outDir, 'useChatKeyboard.ts'),
        'utf8',
      );
      expect(chatKeyboardCode).not.toMatch(
        /import type \{[^}]*AnimatedRef[^}]*\} from ['"]react-native-reanimated['"]/,
      );
      expect(chatKeyboardCode).toMatch(
        /import type \{[^}]*SharedValue[^}]*\} from ['"]react-native-reanimated['"]/,
      );

      expect(typecheckPort(ported.outDir, target)).toEqual([]);
    },
  );

  it('lowers aliased AnimatedRef imports without defining unaliased AnimatedRef', () => {
    const ported = portSource(
      'animated-ref-type/alias',
      {
        'index.ts': `
          import { useAnimatedRef, type AnimatedRef as ScrollRef, type SharedValue } from 'react-native-reanimated';
          import type Reanimated from 'react-native-reanimated';
          export function useAliased(value: SharedValue<number>) {
            const ref: ScrollRef<Reanimated.ScrollView> = useAnimatedRef<Reanimated.ScrollView>();
            return { ref, value };
          }
        `,
      },
      PORT_TARGET.vueTsx,
    );

    const code = readFileSync(join(ported.outDir, 'index.ts'), 'utf8');
    expect(code).not.toMatch(
      /import type \{[^}]*AnimatedRef[^}]*\} from ['"]react-native-reanimated['"]/,
    );
    expect(code).toMatch(/type ScrollRef<[^>]+> = ReturnType<typeof \w+>;/);
    expect(code).not.toMatch(/type AnimatedRef</);
    expect(typecheckPort(ported.outDir, PORT_TARGET.vueTsx)).toEqual([]);
  });

  it('keeps foreign AnimatedRef imports and shadowed local AnimatedRef types untouched', () => {
    const ported = portSource(
      'animated-ref-type/negative',
      {
        'index.ts': `
          export type { ForeignRef } from './foreign';
          export { checkShadow } from './shadowed';
        `,
        'foreign.ts': `
          import type { AnimatedRef } from 'other-motion';
          export type ForeignRef = AnimatedRef<string>;
        `,
        'shadowed.ts': `
          import type { AnimatedRef } from 'react-native-reanimated';
          export function checkShadow(ref: AnimatedRef<object>) {
            type AnimatedRef<T> = { custom: T };
            const local: AnimatedRef<number> = { custom: 1 };
            return { ref, local };
          }
        `,
      },
      PORT_TARGET.vueTsx,
    );

    const foreignCode = readFileSync(join(ported.outDir, 'foreign.ts'), 'utf8');
    expect(foreignCode).toMatch(
      /import type \{[^}]*AnimatedRef[^}]*\} from ['"]other-motion['"]/,
    );
    expect(foreignCode).not.toContain('@symbiote-native/reanimated/');

    const shadowedCode = readFileSync(
      join(ported.outDir, 'shadowed.ts'),
      'utf8',
    );
    expect(shadowedCode).toMatch(/type AnimatedRef<T> = \{\s*custom: T;?\s*\}/);
    writeFileSync(
      join(ported.outDir, 'other-motion.d.ts'),
      "declare module 'other-motion' { export type AnimatedRef<T> = { foreign: T }; }\n",
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.vueTsx)).toEqual([]);
  });

  it('accepts the React adapter animated ref across modules', () => {
    const ported = portSource(
      'animated-ref-type/react',
      {
        'useScrollState.ts': SCROLL_STATE_MODULE,
        'useChatKeyboard.ts': CHAT_KEYBOARD_MODULE,
        'index.ts': CALLER_MODULE,
      },
      PORT_TARGET.react,
    );

    const code = readFileSync(join(ported.outDir, 'useScrollState.ts'), 'utf8');
    expect(code).toMatch(
      /import type \{\s*useAnimatedRef as \w+\s*\} from ['"]@symbiote-native\/reanimated\/react['"]/,
    );
    expect(code).not.toMatch(
      /import type \{[^}]*AnimatedRef[^}]*\} from ['"]react-native-reanimated['"]/,
    );
    expect(typecheckPort(ported.outDir, PORT_TARGET.react)).toEqual([]);
  });
});
