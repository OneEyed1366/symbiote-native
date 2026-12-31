import { computed, ref } from '@vue/runtime-core';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const allTargets = Object.values(PORT_TARGET);

const combinedRefFiles = {
  'useCombinedRef.ts': `
    import { useCallback } from 'react';
    import type { Ref, RefCallback } from 'react';

    const useCombinedRef = <T>(...refs: Ref<T>[]): RefCallback<T> => {
      return useCallback((value: T | null) => {
        for (const ref of refs) {
          if (!ref) continue;
          if (typeof ref === 'function') ref(value);
          else ref.current = value;
        }
      }, refs);
    };

    export default useCombinedRef;`,
  'index.ts': `
    import { useRef, useState } from 'react';
    import type { Ref, RefCallback } from 'react';
    import useCombinedRef from './useCombinedRef';

    export { useCombinedRef };

    export function useDemo(): RefCallback<number> {
      const [externalRef] = useState<Ref<number>>(null);
      const localRef = useRef<number | null>(null);
      return useCombinedRef(localRef, externalRef);
    }`,
};

const composedGestureFiles = {
  'types.ts': `
    export type IGesture = { id: string; tag: number };
    export type IComposed = { mode: string; ids: string[] };`,
  'useComposedGesture.ts': `
    import type { IComposed, IGesture } from './types';

    export function useComposedGesture(
      mode: string,
      ...gestures: IGesture[]
    ): IComposed {
      return {
        mode,
        ids: gestures.map(gesture => gesture.id),
      };
    }`,
  'useSimultaneousGestures.ts': `
    import type { IComposed, IGesture } from './types';
    import { useComposedGesture } from './useComposedGesture';

    export function useSimultaneousGestures(
      ...gestures: IGesture[]
    ): IComposed {
      const composed = useComposedGesture('simultaneous', ...gestures);
      return composed;
    }`,
  'useExclusiveGestures.ts': `
    import type { IComposed, IGesture } from './types';
    import { useComposedGesture } from './useComposedGesture';

    export function useExclusiveGestures(
      ...gestures: IGesture[]
    ): IComposed {
      const composed = useComposedGesture('exclusive', ...gestures);
      return composed;
    }`,
  'index.ts': `
    import { useState } from 'react';
    import type { IComposed, IGesture } from './types';
    import { useExclusiveGestures } from './useExclusiveGestures';
    import { useSimultaneousGestures } from './useSimultaneousGestures';

    export { useExclusiveGestures, useSimultaneousGestures };

    export function useLive(): IComposed {
      const [first] = useState<IGesture>({ id: 'a', tag: 1 });
      const [second] = useState<IGesture>({ id: 'b', tag: 2 });
      return useSimultaneousGestures(first, second);
    }`,
};

const arrayFormFiles = {
  'index.ts': `
    import { useState } from 'react';

    export function useReadonlyRest(...items: readonly number[]): number {
      return items.reduce((sum, n) => sum + n, 0);
    }

    export function useGenericRest(...items: Array<number>): number {
      return items.reduce((sum, n) => sum + n, 0);
    }

    export function useCaller(): number {
      const [value] = useState(1);
      return useReadonlyRest(value, 2) + useGenericRest(3, value);
    }`,
};

it('tracks changing reactive refs passed into a rest-parameter useCombinedRef hook', async () => {
  const port = portSource('rest-param/combined-ref-live', combinedRefFiles);
  expect(statusOf(port, 'useCombinedRef')).toBe('ported');
  expect(statusOf(port, 'useDemo')).toBe('ported');

  const hooks = await import(
    /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
  );
  const objectRef: { current: number | null } = { current: null };
  const firstCalls: Array<number | null> = [];
  const secondCalls: Array<number | null> = [];
  const dynamicRef = ref<((v: number | null) => void) | null>(v =>
    firstCalls.push(v),
  );

  const combined = hooks.useCombinedRef(
    computed(() => objectRef),
    computed(() => dynamicRef.value),
  );

  combined.value(42);
  expect(objectRef.current).toBe(42);
  expect(firstCalls).toEqual([42]);
  expect(secondCalls).toEqual([]);

  dynamicRef.value = v => secondCalls.push(v);
  combined.value(99);
  expect(objectRef.current).toBe(99);
  expect(firstCalls).toEqual([42]);
  expect(secondCalls).toEqual([99]);
});

it('propagates reactive updates through forwarded rest-parameter gesture composition hooks', async () => {
  const port = portSource(
    'rest-param/simultaneous-gestures-live',
    composedGestureFiles,
  );
  expect(statusOf(port, 'useSimultaneousGestures')).toBe('ported');
  expect(statusOf(port, 'useComposedGesture')).toBe('ported');
  expect(statusOf(port, 'useExclusiveGestures')).toBe('ported');
  expect(statusOf(port, 'useLive')).toBe('ported');

  const hooks = await import(
    /* @vite-ignore */ `${port.outDir}/${port.entryOut}`
  );
  const first = ref({ id: 'tap', tag: 1 });
  const second = ref({ id: 'pan', tag: 2 });

  const simultaneous = hooks.useSimultaneousGestures(
    computed(() => first.value),
    computed(() => second.value),
  );
  expect(simultaneous.value).toEqual({
    mode: 'simultaneous',
    ids: ['tap', 'pan'],
  });

  second.value = { id: 'pinch', tag: 3 };
  expect(simultaneous.value).toEqual({
    mode: 'simultaneous',
    ids: ['tap', 'pinch'],
  });

  const exclusive = hooks.useExclusiveGestures(
    { id: 'long', tag: 4 },
    { id: 'fling', tag: 5 },
  );
  expect(exclusive.value).toEqual({
    mode: 'exclusive',
    ids: ['long', 'fling'],
  });
});

it.each(allTargets)(
  'ports and typechecks useCombinedRef rest-parameter hook in %s',
  target => {
    const port = portSource(
      `rest-param/combined-ref-${target}`,
      combinedRefFiles,
      target,
    );
    expect(statusOf(port, 'useCombinedRef')).toBe('ported');
    expect(statusOf(port, 'useDemo')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each(allTargets)(
  'ports and typechecks forwarded useSimultaneousGestures rest-parameter hooks in %s',
  target => {
    const port = portSource(
      `rest-param/simultaneous-gestures-${target}`,
      composedGestureFiles,
      target,
    );
    expect(statusOf(port, 'useSimultaneousGestures')).toBe('ported');
    expect(statusOf(port, 'useComposedGesture')).toBe('ported');
    expect(statusOf(port, 'useExclusiveGestures')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each(allTargets)(
  'ports and typechecks readonly and generic Array rest-parameter annotations in %s',
  target => {
    const port = portSource(
      `rest-param/array-forms-${target}`,
      arrayFormFiles,
      target,
    );
    expect(statusOf(port, 'useReadonlyRest')).toBe('ported');
    expect(statusOf(port, 'useGenericRest')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it('still refuses an array-destructured hook parameter read over time', () => {
  const port = portSource('rest-param/refuse-array-pattern', {
    'index.ts': `
      import { useState } from 'react';
      export function usePair([first, second]: [number, number]): number {
        return first + second;
      }
      export function useLive(): number {
        const [pair] = useState<[number, number]>([1, 2]);
        return usePair(pair);
      }`,
  });
  expect(statusOf(port, 'usePair')).toBe(
    'hook parameter 0 is read over time, not a name',
  );
});
