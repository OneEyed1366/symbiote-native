import {
  defineComponent,
  h,
  nextTick,
  type Component,
} from '@vue/runtime-core';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { mount, unmount } from '@symbiote-native/vue';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

installRecordingFabric();
const root = 90_974;

const targets = [PORT_TARGET.vueSfc, PORT_TARGET.vueTsx];

it.each(targets)(
  'makes an aliased native view available in the first layout effect in %s',
  async target => {
    const port = portSource(
      `vue-native-layout-ref/${target}`,
      {
        'index.tsx': `
      import { useLayoutEffect, useRef } from 'react';
      import { View as NativeView } from 'react-native';
      export function Box({ report }: { report: (method: string) => void }) {
        const node = useRef<NativeView>(null);
        useLayoutEffect(() => { report(typeof node.current?.measure); }, [report]);
        return <NativeView ref={node} />;
      }
    `,
      },
      target,
    );
    expect(statusOf(port, 'Box')).toBe('ported');
    const entry = target === PORT_TARGET.vueTsx ? 'index.tsx' : 'index.ts';
    const { Box }: { Box: Component } = await import(
      /* @vite-ignore */ `${port.outDir}/${entry}`
    );
    const seen: string[] = [];
    const report = (method: string) => seen.push(method);
    mount(root, defineComponent({ render: () => h(Box, { report }) }));
    try {
      await nextTick();
      expect(seen).toEqual(['function']);
    } finally {
      unmount(root);
    }
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);

it.each(targets)(
  'refuses a named useRef on a child without a handle in %s',
  target => {
    const port = portSource(
      `vue-unsupported-ref/${target}`,
      {
        'index.tsx': `
        import { useRef } from 'react';
        import { Child } from './child';
        export function Box() {
          const child = useRef(null);
          return <Child ref={child} />;
        }
      `,
        'child.tsx': `import { View } from 'react-native'; export function Child() { return <View />; }`,
      },
      target,
    );
    expect(statusOf(port, 'Box')).toContain('ref');
  },
);
