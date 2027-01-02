import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { computed, ref } from '@vue/runtime-core';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const allTargets = Object.values(PORT_TARGET);

it.each(allTargets)(
  'keeps a guarded optional callback narrowed inside the returned function in %s',
  target => {
    const port = portSource(
      `guarded-object-member/${target}`,
      {
        'index.ts': `
        import { useState } from 'react';
        type Options = { changed?: (visible: boolean) => void };
        export function useListener({ changed: notify }: Options) {
          return (visible: boolean) => {
            if (!notify) return;
            notify(visible);
          };
        }
        export function useOwner() {
          const [options] = useState<Options>({});
          return useListener(options);
        }`,
      },
      target,
    );
    expect(statusOf(port, 'useListener')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

const simpleAndSiblingFiles = {
  'index.ts': `
    import { useState } from 'react';

    type IOptions = { inverted: boolean; freeze: { value: boolean } };

    function useHandler(
      handlers: { onStart: () => boolean },
      deps: unknown[],
    ): () => boolean {
      const [tag] = useState(deps.length);
      return () => (tag >= 0 ? handlers.onStart() : false);
    }

    export function useChat(options: IOptions): {
      inverted: boolean;
      run: () => boolean;
    } {
      const { inverted, freeze } = options;
      const run = useHandler(
        {
          onStart: () => freeze.value,
        },
        [freeze],
      );
      return { inverted, run };
    }

    export function useCaller(): { inverted: boolean; run: () => boolean } {
      const [opts] = useState<IOptions>({
        inverted: true,
        freeze: { value: false },
      });
      return useChat(opts);
    }
  `,
};

const renamedAndComputedFiles = {
  'index.ts': `
    import { useState } from 'react';

    const DYNAMIC_KEY = 'dyn' as const;

    type IOptions = {
      source: number;
      'dash-key': string;
      dyn: boolean;
    };

    function useSink(value: string): string {
      const [prefix] = useState('v:');
      return prefix + value;
    }

    export function useRenamed(options: IOptions): string {
      const {
        source: renamed,
        'dash-key': dashed,
        [DYNAMIC_KEY]: flag,
      } = options;
      return useSink(\`\${renamed}-\${dashed}-\${flag}\`);
    }

    export function useCaller(): string {
      const [opts] = useState<IOptions>({
        source: 1,
        'dash-key': 'ok',
        dyn: true,
      });
      return useRenamed(opts);
    }
  `,
};

const defaultValueFiles = {
  'index.ts': `
    import { useState } from 'react';

    type IOptions = {
      count?: number | null;
      label?: string;
    };

    function useSummary(count: number | null, label: string): string {
      const [sep] = useState(':');
      return \`\${label}\${sep}\${String(count)}\`;
    }

    export function useDefaults(options: IOptions): string {
      const { count = 10, label: tag = 'fallback' } = options;
      return useSummary(count, tag);
    }

    export function useCaller(): string {
      const [opts] = useState<IOptions>({});
      return useDefaults(opts);
    }
  `,
};

const shorthandBoxedFiles = {
  'index.ts': `
    import { useState } from 'react';

    type IOptions = { freeze: boolean };

    function useBox(box: { freeze: boolean }): boolean {
      const [ready] = useState(true);
      return ready && box.freeze;
    }

    export function useShorthand(options: IOptions): boolean {
      const { freeze } = options;
      return useBox({ freeze });
    }

    export function useCaller(): boolean {
      const [opts] = useState<IOptions>({ freeze: true });
      return useShorthand(opts);
    }
  `,
};

const nestedDestructureFiles = {
  'index.ts': `
    import { useState } from 'react';

    type IOptions = {
      inner: { flag: boolean };
      pair: [number, string];
    };

    function useInner(flag: boolean, first: number): string {
      const [sep] = useState('/');
      return \`\${flag}\${sep}\${first}\`;
    }

    export function useNested(options: IOptions): string {
      const {
        inner: { flag },
        pair: [first],
      } = options;
      return useInner(flag, first);
    }

    export function useCaller(): string {
      const [opts] = useState<IOptions>({
        inner: { flag: true },
        pair: [7, 'x'],
      });
      return useNested(opts);
    }
  `,
};

describe('object-destructured locals passed into reactive hook arguments', () => {
  it.each(allTargets)(
    'ports and typechecks simple object destructuring with sibling bindings kept in %s',
    target => {
      const port = portSource(
        `reactive-object-destructure/simple-${target}`,
        simpleAndSiblingFiles,
        target,
      );
      expect(statusOf(port, 'useChat')).toBe('ported');
      expect(statusOf(port, 'useCaller')).toBe('ported');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    },
  );

  it('keeps sibling bindings working and tracks reactive updates for destructured properties at runtime', async () => {
    const port = portSource(
      'reactive-object-destructure/simple-live',
      simpleAndSiblingFiles,
    );
    expect(statusOf(port, 'useChat')).toBe('ported');

    const code = readFileSync(join(port.outDir, port.entryOut), 'utf8');
    expect(code).toContain('inverted');

    const hooks = await import(
      /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
    );
    const opts = ref({ inverted: true, freeze: { value: false } });
    const result = hooks.useChat(computed(() => opts.value));

    expect(result.value.inverted).toBe(true);
    expect(result.value.run()).toBe(false);

    opts.value = { inverted: false, freeze: { value: true } };
    expect(result.value.inverted).toBe(false);
    expect(result.value.run()).toBe(true);
  });

  it.each(allTargets)(
    'ports and typechecks renamed, string-literal, and computed object keys in %s',
    target => {
      const port = portSource(
        `reactive-object-destructure/renamed-${target}`,
        renamedAndComputedFiles,
        target,
      );
      expect(statusOf(port, 'useRenamed')).toBe('ported');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    },
  );

  it('evaluates renamed, string-literal, and computed keys reactively at runtime', async () => {
    const port = portSource(
      'reactive-object-destructure/renamed-live',
      renamedAndComputedFiles,
    );
    const hooks = await import(
      /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
    );
    const opts = ref({ source: 2, 'dash-key': 'a', dyn: false });
    const out = hooks.useRenamed(computed(() => opts.value));
    expect(out.value).toBe('v:2-a-false');

    opts.value = { source: 9, 'dash-key': 'b', dyn: true };
    expect(out.value).toBe('v:9-b-true');
  });

  it.each(allTargets)(
    'ports and typechecks default values in object destructuring in %s',
    target => {
      const port = portSource(
        `reactive-object-destructure/defaults-${target}`,
        defaultValueFiles,
        target,
      );
      expect(statusOf(port, 'useDefaults')).toBe('ported');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    },
  );

  it('uses exact undefined semantics for default values (preserves null and 0)', async () => {
    const port = portSource(
      'reactive-object-destructure/defaults-live',
      defaultValueFiles,
    );
    const hooks = await import(
      /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
    );
    const opts = ref<{ count?: number | null; label?: string }>({});
    const out = hooks.useDefaults(computed(() => opts.value));
    expect(out.value).toBe('fallback:10');

    opts.value = { count: null, label: 'nil' };
    expect(out.value).toBe('nil:null');

    opts.value = { count: 0, label: '' };
    expect(out.value).toBe(':0');
  });

  it.each(allTargets)(
    'expands shorthand object properties inside boxed hook arguments in %s',
    target => {
      const port = portSource(
        `reactive-object-destructure/shorthand-${target}`,
        shorthandBoxedFiles,
        target,
      );
      expect(statusOf(port, 'useShorthand')).toBe('ported');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    },
  );

  it.each(allTargets)(
    'ports and typechecks nested object and array destructuring in %s',
    target => {
      const port = portSource(
        `reactive-object-destructure/nested-${target}`,
        nestedDestructureFiles,
        target,
      );
      expect(statusOf(port, 'useNested')).toBe('ported');
      expect(typecheckPort(port.outDir, target)).toEqual([]);
    },
  );

  it('refuses rest elements in object destructuring cleanly', () => {
    const port = portSource('reactive-object-destructure/refuse-rest', {
      'index.ts': `
        import { useState } from 'react';
        type IOptions = { a: number; b: string };
        function useInner(rest: { b: string }): string {
          const [p] = useState('!');
          return rest.b + p;
        }
        export function useWithRest(options: IOptions): string {
          const { a, ...rest } = options;
          return a > 0 ? useInner(rest) : '';
        }
        export function useCaller(): string {
          const [opts] = useState<IOptions>({ a: 1, b: 'ok' });
          return useWithRest(opts);
        }
      `,
    });
    expect(statusOf(port, 'useWithRest')).toBe(
      'hook argument rest is taken from a shape with no rule',
    );
  });

  it('refuses object destructuring from a non-trivial initializer to avoid duplicating side effects', () => {
    const port = portSource('reactive-object-destructure/refuse-call-init', {
      'index.ts': `
        import { useState } from 'react';
        let calls = 0;
        function makeOptions() {
          calls += 1;
          return { a: calls, b: calls * 2 };
        }
        function useInner(a: number): number {
          const [offset] = useState(1);
          return a + offset;
        }
        export function useSideEffect(): number {
          const { a, b } = makeOptions();
          return useInner(a) + b;
        }
        export function useCaller(): number {
          const [n] = useState(1);
          return useInner(n) + useSideEffect();
        }
      `,
    });
    expect(statusOf(port, 'useSideEffect')).toBe(
      'hook argument a is taken from a shape with no rule',
    );
  });

  it('ports upstream keyboard-controller useChatKeyboard/index.ios.ts without refusing destructured options', () => {
    const upstreamPath = fileURLToPath(
      new URL(
        '../../node_modules/react-native-keyboard-controller/src/components/KeyboardChatScrollView/useChatKeyboard/index.ios.ts',
        import.meta.url,
      ),
    );
    if (!existsSync(upstreamPath)) return;

    const port = portSource('reactive-object-destructure/use-chat-keyboard', {
      'src/hooks.ts': `
        import { useState } from 'react';
        export function useKeyboardHandler(
          handler: Record<string, (e: { height: number }) => void>,
          deps?: unknown[],
        ): void {
          const [count] = useState(deps?.length ?? 0);
          void handler;
          void count;
        }
      `,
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
    });

    expect(statusOf(port, 'useChatKeyboard')).toBe('ported');
  });
});
