import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, createElement, useEffect, useRef } from 'react';
import {
  Animated as NativeAnimated,
  mount,
  unmount,
} from '@symbiote-native/react';
import { getNativeTag, type ISymbioteNode } from '@symbiote-native/engine';
import { expect, it, vi } from 'vitest';
import { portSource } from '../../../../apps/react-migrator/src/port/rules-harness';
import { PORT_TARGET } from '../../../../apps/react-migrator/src/port/targets';
import { WorkletEventHandler } from 'react-native-reanimated/src/WorkletEventHandler.native';
import { installWrapperHost } from '../../test-support/wrapper-host';
import { workletOf } from '../../test-support/worklet';
import { createAnimatedComponent } from './index';

const events = vi.hoisted(() => ({
  register: vi.fn(() => 701),
  unregister: vi.fn(),
}));
vi.mock('react-native-reanimated/src/core', async importOriginal => ({
  ...(await importOriginal<object>()),
  registerEventHandler: events.register,
  unregisterEventHandler: events.unregister,
}));
vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: () => 'view',
}));

it('dispatches the generated keyboard command and registers its nested animated host', async () => {
  const fixture = join(
    process.cwd(),
    'apps/react-migrator/src/port/fixtures/keyboard-runtime',
  );
  const source = (name: string) =>
    readFileSync(join(fixture, `${name}.ts.txt`), 'utf8');
  const port = portSource(
    'react-keyboard-runtime',
    {
      'index.ts': `export * from './internal'; export * from './specs/KeyboardControllerViewNativeComponent';`,
      'internal.ts': source('internal'),
      'specs/KeyboardControllerViewNativeComponent.ts': source(
        'KeyboardControllerViewNativeComponent',
      ),
      'utils/findNodeHandle/index.ts': `import { findNodeHandle } from 'react-native'; export { findNodeHandle };`,
    },
    PORT_TARGET.react,
  );
  expect(port.entries.filter(entry => entry.status === 'refused')).toEqual([]);
  const { useEventHandlerRegistration } = await import(
    /* @vite-ignore */ join(port.outDir, 'internal.ts')
  );
  const { Commands } = await import(
    /* @vite-ignore */ join(
      port.outDir,
      'specs/KeyboardControllerViewNativeComponent.ts',
    )
  );
  const handler = {
    workletEventHandler: new WorkletEventHandler(
      workletOf(() => undefined, []),
      ['onKeyboardMove'],
    ),
  };
  const nodes: ISymbioteNode[] = [];
  const NativeView = (props: object) => createElement('view', props);
  const Wrapped = createAnimatedComponent(
    NativeAnimated.createAnimatedComponent(NativeView),
  );
  function Screen() {
    const ref = useRef<ISymbioteNode | null>(null);
    const registerHandler = useEventHandlerRegistration(ref);
    useEffect(() => registerHandler(handler), [registerHandler]);
    return createElement(Wrapped, {
      ref: (node: ISymbioteNode | null) => {
        ref.current = node;
        if (node) nodes.push(node);
      },
    });
  }
  const host = installWrapperHost();
  const unregister = vi.spyOn(
    handler.workletEventHandler,
    'unregisterFromEvents',
  );
  expect(unregister).not.toHaveBeenCalled();
  const root = 16_091;
  try {
    act(() => mount(root, createElement(Screen)));
    const node = nodes[0];
    if (!node) throw new Error('keyboard host did not mount');
    const committed = host.fabric.committedRecordOf(node);
    expect(committed).toBeDefined();
    const tag = getNativeTag(node);
    expect(tag).toBeGreaterThan(0);
    Commands.synchronizeFocusedInputLayout(node);
    expect(host.fabric.commands).toContainEqual({
      handle: node,
      viewName: 'RCTView',
      commandName: 'synchronizeFocusedInputLayout',
      args: [],
    });
    expect(events.register).toHaveBeenCalledOnce();
    expect(events.register).toHaveBeenCalledWith(
      expect.any(Function),
      'onKeyboardMove',
      tag,
    );
    act(() => unmount(root));
    expect(unregister).toHaveBeenCalledOnce();
    expect(unregister).toHaveBeenCalledWith(tag);
    expect(events.unregister).toHaveBeenCalledExactlyOnceWith(701);
  } finally {
    act(() => unmount(root));
  }
});
