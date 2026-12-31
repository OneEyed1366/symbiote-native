import { join } from 'node:path';
import type { JSX } from 'solid-js';
import { createRoot } from 'solid-js';
import { expect, it, vi } from 'vitest';
import { setNativeViewConfigSource } from '@symbiote-native/solid';
import {
  codegenNativeCommands,
  createSurface,
  isSymbioteNode,
  type ISymbioteNode,
} from '@symbiote-native/engine';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

// `NativeView` draws its children through `DrawNode`, whose helpers exist beside it in a port
const port = portSource(
  'solid-native-view-runtime',
  {
    'index.tsx': `
import { ScrollView, RefreshControl } from 'react-native';
export function App() {
  return <ScrollView refreshControl={<RefreshControl refreshing={false} />} />;
}
`,
  },
  PORT_TARGET.solid,
);
const {
  NativeView,
}: { NativeView: (props: Record<string, unknown>) => JSX.Element } =
  await import(/* @vite-ignore */ join(port.outDir, 'native-view.ts'));

const fabric = installRecordingFabric();
const view = 'NativePlayback';
setNativeViewConfigSource(name =>
  name === view ? { validAttributes: {} } : undefined,
);

it('dispatches the initial command from a mounted ref, never from a discarded view', () => {
  const surface = createSurface(92_353);
  const discarded = vi.fn();
  const stale = createRoot(dispose => {
    const node = NativeView({ view, ref: discarded });
    dispose();
    return node;
  });
  const commands = codegenNativeCommands<{
    play(node: ISymbioteNode, start: number): void;
  }>({ supportedCommands: ['play'] });
  const ref = (node: ISymbioteNode) => commands.play(node, 0);
  createRoot(dispose => {
    try {
      const active = NativeView({ view, ref });
      if (!isSymbioteNode(active) || !isSymbioteNode(stale))
        throw new Error('Expected native views');
      surface.appendChild(stale);
      surface.appendChild(active);
      surface.commit();
      expect(fabric.commands).toHaveLength(1);
      expect(fabric.commands[0]?.handle).toBe(active);
      expect(fabric.commands[0]?.args).toEqual([0]);
      expect(discarded).not.toHaveBeenCalled();
    } finally {
      dispose();
    }
  });
});
