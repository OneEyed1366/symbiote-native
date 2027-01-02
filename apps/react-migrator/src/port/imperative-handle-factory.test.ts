import { defineComponent, h, nextTick, shallowRef } from '@vue/runtime-core';
import type { Component } from '@vue/runtime-core';
import { mount, unmount } from '@symbiote-native/vue';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { expect, it, vi } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from './rules-harness';
import { PORT_TARGET } from './targets';

const source = `
  import * as React from 'react';
  import { View } from 'react-native';
  type Handle = React.ComponentRef<typeof View> & { reveal: () => void };
  export const Box = React.forwardRef<Handle, { notify: (attached: boolean) => void }>(
    function Box({ notify }, ref) {
      const inner = React.useRef<React.ComponentRef<typeof View>>(null);
      React.useImperativeHandle(ref, () => {
        const node = inner.current;
        if (node) {
          const extended = node as Handle;
          extended.reveal = () => notify(true);
          return extended;
        }
        return { reveal: () => notify(false) } as Handle;
      }, [notify]);
      return <View ref={inner} />;
    },
  );
`;

it.each(
  Object.values(PORT_TARGET).filter(target => target !== PORT_TARGET.react),
)('ports a ref extended conditionally with a fallback method in %s', target => {
  const ported = portSource(
    `conditional-handle-${target}`,
    { 'index.tsx': source },
    target,
  );
  expect(statusOf(ported, 'Box')).toBe('ported');
  expect(typecheckPort(ported.outDir, target)).toEqual([]);
});

it('refuses a fallback that exposes a different method', () => {
  const code = source.replace('return { reveal:', 'return { other:');
  const ported = portSource('conditional-handle-mismatch', {
    'index.tsx': code,
  });
  expect(statusOf(ported, 'Box')).toContain('useImperativeHandle');
});

it.each([true, false])(
  'selects the handle after mount with attached=%s',
  async attached => {
    const code = attached ? source : source.replace('ref={inner}', '');
    const ported = portSource(`conditional-live-${attached}`, {
      'index.tsx': code,
    });
    expect(statusOf(ported, 'Box')).toBe('ported');
    const port: { Box: Component } = await import(
      /* @vite-ignore */ `${ported.outDir}/index.ts`
    );
    installRecordingFabric();
    const ref = shallowRef<{ reveal(): void; measure: unknown } | null>(null);
    const notify = vi.fn();
    const root = 90_853;
    mount(
      root,
      defineComponent({ render: () => h(port.Box, { ref, notify }) }),
    );
    try {
      await nextTick();
      expect(notify).not.toHaveBeenCalled();
      ref.value?.reveal();
      expect(notify).toHaveBeenCalledWith(attached);
      expect(typeof ref.value?.measure).toBe(
        attached ? 'function' : 'undefined',
      );
    } finally {
      unmount(root);
    }
    expect(ref.value).toBeNull();
  },
);
