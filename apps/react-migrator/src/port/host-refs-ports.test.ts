// A local ref on a native element reaches the node, whose own methods the component then calls
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

// Angular renders only a native root yet, so a component of its own stays out of this table
const TARGETS = [
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
];

const MEASURES_ITSELF = [
  "import * as React from 'react';",
  "import { Pressable, View } from 'react-native';",
  'export function Box() {',
  '  const boxRef = React.useRef<View>(null);',
  '  const report = (): void => {',
  '    boxRef.current?.measure((_x, _y, width) => {',
  '      console.warn(width);',
  '    });',
  '  };',
  '  return (',
  '    <Pressable onPress={report}>',
  '      <View ref={boxRef} />',
  '    </Pressable>',
  '  );',
  '}',
];

const REF_ON_A_COMPONENT = [
  "import * as React from 'react';",
  "import { View } from 'react-native';",
  "import { Inner } from './inner';",
  'export function Box() {',
  '  const innerRef = React.useRef(null);',
  '  return (',
  '    <View>',
  '      <Inner ref={innerRef} />',
  '    </View>',
  '  );',
  '}',
];

const INNER = [
  "import { View } from 'react-native';",
  'export function Inner() {',
  '  return <View />;',
  '}',
];

it('preserves the native handle type through a cast component alias in Svelte', () => {
  const ported = portSource(
    'svelte-native-alias-handle',
    {
      'ButtonNativeComponent.ts': `import type { ViewProps } from 'react-native';
      import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
      export default codegenNativeComponent<ViewProps>('RNGestureHandlerButton');`,
      'index.ts': `
      import type React from 'react';
      import type { HostComponent, ViewProps } from 'react-native';
      import type { IHostInstance } from '@symbiote-native/svelte';
      import Native from './ButtonNativeComponent';
      export const Button = Native as HostComponent<ViewProps>;
      export type Handle = React.ComponentRef<typeof Button>;
      export function acceptHost(node: IHostInstance): Handle { return node; }
    `,
    },
    PORT_TARGET.svelte,
  );
  expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
});

it('resolves imported native aliases in ambient React component ref types', () => {
  const ported = portSource(
    'svelte-imported-native-alias-handle',
    {
      'ButtonNativeComponent.ts': `import type { ViewProps } from 'react-native';
      import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
      export default codegenNativeComponent<ViewProps>('RNGestureHandlerButton');`,
      'Button.ts': `import Native from './ButtonNativeComponent';
      import type { HostComponent, ViewProps } from 'react-native';
      const Button = Native as HostComponent<ViewProps>;
      export default Button;`,
      'index.ts': `
      import type Button from './Button';
      import type { View } from 'react-native';
      import type { IHostInstance } from '@symbiote-native/svelte';
      export function acceptButton(node: IHostInstance): React.ComponentRef<typeof Button> { return node; }
      export function acceptView(node: IHostInstance): React.ComponentRef<typeof View> { return node; }
    `,
    },
    PORT_TARGET.svelte,
  );
  expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
});

it('accepts the adapter host in a forwarded View callback ref in Svelte', () => {
  const ported = portSource(
    'svelte-native-view-ref-type',
    {
      'index.ts': `
      import type React from 'react';
      import type { View } from 'react-native';
      import type { IHostInstance } from '@symbiote-native/svelte';
      export function publish(ref: React.Ref<View>, node: IHostInstance) {
        if (typeof ref === 'function') ref(node);
      }
    `,
    },
    PORT_TARGET.svelte,
  );
  expect(typecheckPort(ported.outDir, PORT_TARGET.svelte)).toEqual([]);
});

it.each([...TARGETS, PORT_TARGET.angular, PORT_TARGET.react])(
  'exports an extended native View ref with both host and capture methods in %s',
  target => {
    const files = {
      'ref.ts': `
        import React from 'react';
        import { View as NativeView } from 'react-native';
        export type ViewShotRef = React.ComponentRef<typeof NativeView> & {
          capture(): Promise<string>;
        };
      `,
      'index.ts': `
        import type { ViewShotRef } from './ref';
        export type { ViewShotRef } from './ref';
        export function capture(node: ViewShotRef): Promise<string> {
          node.measure(() => {});
          return node.capture();
        }
      `,
    };
    const ported = portSource(`extended-view-ref-${target}`, files, target);

    expect(statusOf(ported, 'ViewShotRef')).toBe('ported');
    expect(statusOf(ported, 'capture')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  },
);

it.each([...TARGETS, PORT_TARGET.angular, PORT_TARGET.react])(
  'accepts host nodes alongside components and web nodes without widening other targets in %s',
  target => {
    const files = {
      'index.ts': `
        import React from 'react';
        import { View } from 'react-native';
        interface WebNode { readonly nodeType: number }
        type Target = number | React.Component | WebNode | null |
          React.RefObject<React.Component | WebNode | null>;
        export function resolveTarget(target: Target) {
          const node: number | React.Component | WebNode | null =
            target && typeof target === 'object' && 'current' in target
              ? target.current : target;
          return node;
        }
        export function checkTargets(view: React.ComponentRef<typeof View>, component: React.Component) {
          resolveTarget(view);
          resolveTarget({ current: view });
          resolveTarget(component);
          resolveTarget({ current: component });
          resolveTarget({ nodeType: 1 });
          resolveTarget({ current: null });
          resolveTarget(42);
          resolveTarget(null);
          const invalid: string = 'invalid';
          resolveTarget(invalid);
          resolveTarget({ current: 42 });
        }
      `,
    };
    const port = portSource(`host-target-${target}`, files, target);

    expect(statusOf(port, 'checkTargets')).toBe('ported');
    expect(typecheckPort(port.outDir, target)).toEqual([
      expect.stringContaining("Argument of type 'string'"),
      expect.stringContaining("Type 'number' is not assignable"),
    ]);
  },
);

describe.each(TARGETS)('a ref on a native element in a %s port', target => {
  it('is carried and the call on it passes tsc', () => {
    const files = { 'index.tsx': MEASURES_ITSELF.join('\n') };
    const ported = portSource(`host-ref-measure-${target}`, files, target);

    expect(statusOf(ported, 'Box')).toBe('ported');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });

  it('keeps refusing a ref on a component, where the ref reaches an instance', () => {
    const files = {
      'index.tsx': REF_ON_A_COMPONENT.join('\n'),
      'inner.tsx': INNER.join('\n'),
    };
    const ported = portSource(`host-ref-component-${target}`, files, target);

    expect(statusOf(ported, 'Box')).toContain('ref');
  });
});

describe('a ref on a native element in a vue-sfc port', () => {
  it('hands the node to the ref box through a function ref', () => {
    const files = { 'index.tsx': MEASURES_ITSELF.join('\n') };
    const { outDir } = portSource(
      'host-ref-vue-shape',
      files,
      PORT_TARGET.vueSfc,
    );

    expect(readFileSync(join(outDir, 'Box.vue'), 'utf8')).toContain(':ref="');
  });
});
