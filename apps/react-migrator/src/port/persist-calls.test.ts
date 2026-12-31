// `event.persist()` kept a pooled React event, as a web view still calls it on a load error
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { createElement, useState } from 'react';
import { mount, unmount } from '@symbiote-native/react';
import { setNativeViewConfigSource } from '@symbiote-native/engine';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { typecheckPort } from '../oracle/typecheck';
import '../slow-compile.fixture';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const FILES = {
  'types.ts': [
    "import type { NativeSyntheticEvent } from 'react-native';",
    'export type IErrorEvent = NativeSyntheticEvent<{ code: number }>;',
  ].join('\n'),
  'index.ts': [
    "import { useCallback } from 'react';",
    "import type { IErrorEvent } from './types';",
    'type IStore = { persist: () => void };',
    'export function useErrorLog(log: (code: number) => void) {',
    '  return useCallback(',
    '    (failure: IErrorEvent) => {',
    '      failure.persist();',
    '      log(failure.nativeEvent.code);',
    '    },',
    '    [log],',
    '  );',
    '}',
    'export function isStopped(event: IErrorEvent): boolean {',
    '  event.persist();',
    '  return event.isDefaultPrevented();',
    '}',
    'export function save(store: IStore): void {',
    '  store.persist();',
    '}',
  ].join('\n'),
};

vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: (name: string) => name,
}));

const VIEW = 'RNCPressShape';
const ROOT = 92_118;
const shape = portSource(
  'react-press-shape',
  {
    'ShapeNativeComponent.ts': `
    import codegenNativeComponent from 'react-native/Libraries/Utilities/codegenNativeComponent';
    import type { ViewProps } from 'react-native';
    export default codegenNativeComponent<ViewProps>('${VIEW}');`,
    'index.tsx': `
    import { Component } from 'react';
    import type { NativeSyntheticEvent } from 'react-native';
    import Shape from './ShapeNativeComponent';
    type Press = NativeSyntheticEvent<{ timestamp: number }>;
    export class Circle extends Component<{
      disabled: boolean;
      onPressIn?: () => void;
      onPress?: (held: boolean, time: number) => void;
    }> {
      start?: Press;
      grant = (event: Press) => { event.persist(); this.start = event; this.props.onPressIn?.(); };
      release = (event: Press) => {
        if (this.start) this.props.onPress?.(this.start.isPersistent(), event.nativeEvent.timestamp);
      };
      render() {
        return <Shape onStartShouldSetResponder={() => !this.props.disabled}
          onResponderGrant={this.grant} onResponderRelease={this.release} />;
      }
    }`,
  },
  PORT_TARGET.react,
);

const fabric = installRecordingFabric();
setNativeViewConfigSource(name =>
  name === VIEW ? { validAttributes: {} } : undefined,
);

it.each(['enabled', 'disabled', 'replace', 'remove', 'retry'] as const)(
  'reads the current onPress at release: %s',
  async scenario => {
    const { Circle } = await import(
      /* @vite-ignore */ join(shape.outDir, shape.entryOut)
    );
    const initial = vi.fn();
    const replacement = vi.fn();
    function App() {
      const [pressed, setPressed] = useState(false);
      const onPress = pressed && scenario === 'replace' ? replacement : initial;
      return createElement(Circle, {
        disabled: scenario === 'disabled',
        onPressIn: () => setPressed(true),
        onPress: pressed && scenario === 'remove' ? undefined : onPress,
      });
    }
    try {
      mount(ROOT, createElement(App));
      const target = fabric.find(
        node => node.viewName === VIEW,
      )?.instanceHandle;
      if (!target || typeof target !== 'object')
        throw new Error('Missing shape handle');
      const gesture = (
        timestamp: number,
        finish: 'topTouchCancel' | 'topTouchEnd',
      ) => {
        const point = { identifier: 1, target, pageX: 5, pageY: 5, timestamp };
        fabric.fireEvent(target, 'topTouchStart', {
          target,
          touches: [point],
          changedTouches: [point],
          timestamp,
        });
        const end = { ...point, timestamp: timestamp + 10 };
        fabric.fireEvent(target, finish, {
          target,
          touches: [],
          changedTouches: [end],
          timestamp: end.timestamp,
        });
      };
      if (scenario === 'retry') {
        gesture(989, 'topTouchCancel');
        expect(initial).not.toHaveBeenCalled();
      }
      gesture(1_000, 'topTouchEnd');
      const calls = [[true, 1_010]];
      expect(initial.mock.calls).toEqual(
        scenario === 'enabled' || scenario === 'retry' ? calls : [],
      );
      expect(replacement.mock.calls).toEqual(
        scenario === 'replace' ? calls : [],
      );
    } finally {
      unmount(ROOT);
      fabric.reset();
    }
  },
);

const TARGETS = [
  PORT_TARGET.react,
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.svelte,
  PORT_TARGET.solid,
  PORT_TARGET.angular,
];

describe.each(TARGETS)('persist, in %s', target => {
  it('keeps persistence observable on events and leaves other values alone', () => {
    const ported = portSource(`persist-calls/${target}`, FILES, target);
    const written = readFileSync(join(ported.outDir, 'index.ts'), 'utf8');

    expect(written).toContain('event.persist()');
    expect(written).toContain('failure.persist()');
    expect(written).toContain('store.persist');
    expect(typecheckPort(ported.outDir, target)).toEqual([]);
  });
});
