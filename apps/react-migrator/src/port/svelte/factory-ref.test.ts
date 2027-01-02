import '../../slow-compile.fixture';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { expect, it, vi } from 'vitest';
import { typecheckPort } from '../../oracle/typecheck';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';
import { mergeProps } from '../../../../../adapters/svelte/src/port-runtime/merge-props';

const source = `
  import * as React from 'react';
  import { useImperativeHandle, useRef } from 'react';
  type NativeViewGestureHandlerProps = { enabled?: boolean };
  export default function createNativeWrapper<P>(
    Component: React.ComponentType<P>,
    config: Readonly<NativeViewGestureHandlerProps> = {}
  ) {
    const ComponentWrapper = (props: P & NativeViewGestureHandlerProps & {
      ref?: React.Ref<React.ComponentType<any> | null> | undefined;
    }) => {
      const child = useRef<React.ComponentType<P>>(null);
      const handler = useRef<React.ComponentType<P>>(null);
      useImperativeHandle(props.ref, () => {
        if (!child.current || !handler.current) return null;
        child.current.handlerTag = handler.current.handlerTag;
        return child.current;
      }, [child, handler]);
      return <Handler {...config} ref={handler}><Component {...props} ref={child} /></Handler>;
    };
    return ComponentWrapper;
  }
`;

it('publishes the tagged child to the current ref and cleans up the previous receiver', () => {
  const result = portSource(
    'svelte-factory-ref',
    { 'index.tsx': source },
    PORT_TARGET.svelte,
  );
  expect(statusOf(result, 'createNativeWrapper')).toBe('ported');
  const code = readFileSync(join(result.outDir, 'index.ts'), 'utf8');
  const { outputText } = ts.transpileModule(code, {
    compilerOptions: {
      target: ts.ScriptTarget.ESNext,
      module: ts.ModuleKind.ESNext,
    },
  });
  const effects: (() => () => void)[] = [];
  const factory = new Function(
    'Handler',
    'runEffect',
    'mergeProps',
    '_renderer',
    outputText.replace(/^import .*$/gm, '').replace('export default', 'return'),
  );
  const create = factory(
    (
      anchor: unknown,
      props: { ref: { current: unknown }; children: (anchor: unknown) => void },
    ) => {
      props.ref.current = { handlerTag: 17 };
      props.children(anchor);
    },
    (run: () => () => void) => effects.push(run),
    Object.assign(mergeProps.bind(null), {
      snippet: (_renderer: unknown, snippet: unknown) => snippet,
    }),
    {},
  );
  const node = {};
  const wrap = create(
    (_anchor: unknown, props: { ref: { current: unknown } }) => {
      props.ref.current = node;
    },
  );
  const box = { current: null };
  const dispose = vi.fn();
  const callback = vi.fn(() => dispose);
  const props: { ref: typeof box | typeof callback } = { ref: box };
  wrap('anchor', props);
  const clear = effects[0]();
  expect(box.current).toBe(node);
  expect(node).toEqual({ handlerTag: 17 });
  props.ref = callback;
  clear();
  expect(box.current).toBeNull();
  effects[0]()();
  expect(callback.mock.calls).toEqual([[node]]);
  expect(dispose).toHaveBeenCalledOnce();
});

it('narrows useImperativeHandle ref target safely for Solid Ref<Component>', () => {
  const ported = portSource(
    'solid-factory-imperative-handle-ref',
    {
      'index.tsx': source,
    },
    PORT_TARGET.solid,
  );

  expect(statusOf(ported, 'createNativeWrapper')).toBe('ported');
  const errors = typecheckPort(ported.outDir, PORT_TARGET.solid);
  expect(
    errors.filter(error => error.includes("does not exist on type 'never'")),
  ).toEqual([]);
});

it('keeps displayName readable on a Svelte factory Component parameter', () => {
  const ported = portSource(
    'svelte-factory-display-name',
    {
      'index.tsx': `
        import * as React from 'react';
        type HandlerProps = { enabled?: boolean };
        declare function Handler(props: HandlerProps & { children?: React.ReactNode }): React.ReactElement;
        export default function createNativeWrapper<P extends object>(
          Component: React.ComponentType<P>,
          config: Readonly<HandlerProps> = {}
        ) {
          const Wrapper = (props: P & HandlerProps) => (
            <Handler {...config}><Component {...props} /></Handler>
          );
          Wrapper.displayName = Component?.displayName || 'Wrapper';
          return Wrapper;
        }
      `,
    },
    PORT_TARGET.svelte,
  );

  expect(statusOf(ported, 'createNativeWrapper')).toBe('ported');
  const code = readFileSync(join(ported.outDir, 'index.ts'), 'utf8');
  expect(code).toContain('displayName?: string');
  const errors = typecheckPort(ported.outDir, PORT_TARGET.svelte);
  expect(errors.filter(error => error.includes('displayName'))).toEqual([]);
});
