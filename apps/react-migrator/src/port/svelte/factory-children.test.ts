import '../../slow-compile.fixture';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';
import { mergeProps } from '../../../../../adapters/svelte/src/port-runtime/merge-props';
import { typecheckPort } from '../../oracle/typecheck';

function portSvelte(
  source: string,
  name = 'svelte-factory-children',
  entryName = 'createNativeWrapper',
) {
  const result = portSource(
    name,
    {
      'index.ts': `export { default } from './createNativeWrapper';`,
      'createNativeWrapper.tsx': source,
    },
    PORT_TARGET.svelte,
  );
  const runeFile = join(result.outDir, 'createNativeWrapper.runes.svelte.ts');
  const file = existsSync(runeFile)
    ? runeFile
    : join(result.outDir, 'createNativeWrapper.ts');
  const code = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const status = statusOf(result, entryName);
  return { ...result, code, status };
}

describe('svelte component factory with JSX children', () => {
  it('forwards its children through a component factory', () => {
    const { status, code } = portSvelte(
      `
      import React from 'react';
      type Props = { id: string; children?: React.ReactNode };
      function createNativeWrapper(type: string) {
        const Wrapper = (props: Props) =>
          <Source id={props.id} type={type}>{props.children}</Source>;
        return Wrapper;
      }
      export default createNativeWrapper;
    `,
      'svelte-forward-factory-children',
    );
    expect(status).toBe('ported');
    expect(code).toMatch(/get children\(\)\s*\{\s*return props\.children;/);
  });
  it('wraps native React Native primitives through the target component contract', () => {
    const port = portSource(
      'svelte-factory-native-host',
      {
        'factory.tsx': `
        import React from 'react';
        import { Frame } from './Frame';
        export default function wrap<P extends object>(Component: React.ComponentType<P>) {
          const Wrapper = (props: P) => <Frame><Component {...props} /></Frame>;
          Wrapper.displayName = typeof Component === 'string' ? Component : 'Wrapper';
          return Wrapper;
        }`,
        'Frame.tsx': `import { View } from 'react-native'; import type { ReactNode } from 'react';
        export function Frame({ children }: { children?: ReactNode }) { return <View>{children}</View>; }`,
        'Native.ts': `import type { ViewProps } from 'react-native';
        import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
        export default codegenNativeComponent<ViewProps>('RNGestureHandlerButton');`,
        'index.tsx': `
        import wrap from './factory';
        import Native from './Native';
        import { TextInput, type TextInputProps, type ViewProps, type HostComponent } from 'react-native';
        export const Input = wrap<TextInputProps>(TextInput);
        export const Button = wrap<ViewProps>(Native as HostComponent<ViewProps>);
        export function App() { return <Input value="hello" />; }`,
      },
      PORT_TARGET.svelte,
    );
    expect(statusOf(port, 'wrap')).toBe('ported');
    expect(statusOf(port, 'App')).toBe('ported');
    expect(typecheckPort(port.outDir, PORT_TARGET.svelte)).toEqual([]);
  });

  it('projects a single child component in a v3-style native wrapper factory', () => {
    const { code, status } = portSvelte(
      `
      import React from 'react';
      function createNativeWrapper(Component, config = {}) {
        const ComponentWrapper = (props) => {
          const { ref, ...restProps } = props;
          const native = useNativeGesture({ ...config, ...restProps });
          return (
            <DetectorComponent gesture={native}>
              <Component {...restProps} ref={ref} />
            </DetectorComponent>
          );
        };
        ComponentWrapper.displayName = 'ComponentWrapper';
        return ComponentWrapper;
      }
      export default createNativeWrapper;
      `,
      'svelte-factory-children-v3',
    );
    expect(status).toBe('ported');
    expect(code).toContain('DetectorComponent');
    expect(code).toContain('Component');
    expect(code).toContain('children');
    expect(code).toContain('ref');
  });

  it('projects a single child component with local refs in a handlers-style native wrapper factory', () => {
    const { code, status } = portSvelte(
      `
      import React, { useRef, useImperativeHandle } from 'react';
      function createNativeWrapper(Component, config = {}) {
        const ComponentWrapper = (props) => {
          const { gestureHandlerProps, childProps } = Object.keys(props).reduce(
            (res, key) => {
              if (key === 'enabled') res.gestureHandlerProps[key] = props[key];
              else res.childProps[key] = props[key];
              return res;
            },
            { gestureHandlerProps: { ...config }, childProps: {} }
          );
          const _ref = useRef(null);
          const _gestureHandlerRef = useRef(null);
          useImperativeHandle(props.ref, () => _ref.current, []);
          return (
            <NativeViewGestureHandler {...gestureHandlerProps} ref={_gestureHandlerRef}>
              <Component {...childProps} ref={_ref} />
            </NativeViewGestureHandler>
          );
        };
        return ComponentWrapper;
      }
      export default createNativeWrapper;
      `,
      'svelte-factory-children-handlers',
    );
    expect(status).toBe('ported');
    const effects: (() => () => void)[] = [];
    const factory = new Function(
      'NativeViewGestureHandler',
      'runEffect',
      'mergeProps',
      '_renderer',
      code.replace(/^import .*$/gm, '').replace('export default', 'return'),
    );
    const create = factory(
      (_anchor: unknown, props: { children: (anchor: string) => void }) =>
        props.children('inner'),
      (effect: () => () => void) => effects.push(effect),
      Object.assign(mergeProps.bind(null), {
        snippet: (_renderer: unknown, snippet: unknown) => snippet,
      }),
      {},
    );
    const node = { id: 42 };
    const wrap = create(
      (anchor: string, props: { ref: { current: unknown }; title: string }) => {
        expect(anchor).toBe('inner');
        expect(props.title).toBe('child');
        props.ref.current = node;
      },
    );
    const box = { current: null };
    wrap('outer', { ref: box, title: 'child' });
    const clear = effects[0]();
    expect(box.current).toBe(node);
    clear();
    expect(box.current).toBeNull();
    const calls: unknown[] = [];
    wrap('outer', {
      ref: (value: unknown) => calls.push(value),
      title: 'child',
    });
    effects[1]()();
    expect(calls).toEqual([node, null]);
  });

  it('refuses multiple JSX children in a component factory', () => {
    const { status } = portSvelte(
      `
      import React from 'react';
      function createWrapper(Component) {
        return (props) => (
          <Outer {...props}>
            <Component {...props} />
            <Component {...props} />
          </Outer>
        );
      }
      export default createWrapper;
      `,
      'svelte-factory-children-multiple',
      'createWrapper',
    );
    expect(status).toContain('unsupported JSX children in a component factory');
  });

  it('refuses an intrinsic outer element with JSX children', () => {
    const { status } = portSvelte(
      `
      import React from 'react';
      function createWrapper(Component) {
        return (props) => (
          <div {...props}>
            <Component {...props} />
          </div>
        );
      }
      export default createWrapper;
      `,
      'svelte-factory-children-intrinsic',
      'createWrapper',
    );
    expect(status).toContain('unsupported JSX children in a component factory');
  });

  it('refuses an outer element that already specifies a children attribute', () => {
    const { status } = portSvelte(
      `
      import React from 'react';
      function createWrapper(Component) {
        return (props) => (
          <Outer {...props} children={null}>
            <Component {...props} />
          </Outer>
        );
      }
      export default createWrapper;
      `,
      'svelte-factory-children-explicit-attr',
      'createWrapper',
    );
    expect(status).toContain('unsupported JSX children in a component factory');
  });

  it('ports headless memo and forwardRef factories returning null', () => {
    const style = portSvelte(
      `
      import React, { memo, useEffect } from 'react';
      export function createStyleObject(name: string) {
        const Component = memo((props: { value?: string }) => {
          useEffect(() => {
            void name;
            void props.value;
          }, [props.value]);
          return null;
        });
        Component.displayName = name;
        return Component;
      }
      `,
      'svelte-factory-headless-memo',
      'createStyleObject',
    );
    expect(style.status).toBe('ported');

    const layer = portSvelte(
      `
      import React, { forwardRef, useImperativeHandle, useState } from 'react';
      export function createLayer(name: string) {
        const Layer = forwardRef<{ ping: () => void }, { id: string }>((props, ref) => {
          const [extra, setExtra] = useState<Partial<{ id: string }>>({});
          useImperativeHandle(ref, () => ({
            ping: () => setExtra(prev => ({ ...prev, id: props.id })),
          }));
          void extra;
          return null;
        });
        Layer.displayName = name;
        return Layer;
      }
      `,
      'svelte-factory-headless-layer',
      'createLayer',
    );
    expect(layer.status).toBe('ported');
  });
});
