import { createComponent } from 'solid-js';
import { expect, it, vi } from 'vitest';

vi.mock('react-native/Libraries/Utilities/codegenNativeComponent', () => ({
  default: (name: string) => name,
}));
import { mount, unmount } from '@symbiote-native/solid';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { animatedHostFiles } from '../port/animated-host-ref.fixture';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

it('keeps the animated native view in the registered box until disposal', async () => {
  const port = portSource(
    'solid-animated-host',
    animatedHostFiles,
    PORT_TARGET.solid,
  );
  expect(statusOf(port, 'Owner')).toBe('ported');
  const fabric = installRecordingFabric();
  const { Owner } = await import(/* @vite-ignore */ `${port.outDir}/index.tsx`);
  let box: { current: unknown } = { current: null };
  const register = (next: typeof box) => {
    box = next;
  };
  const root = 90_978;
  try {
    mount(root, () => createComponent(Owner, { register }));
    await new Promise(resolve => setTimeout(resolve, 0));
    const node = fabric.find(each => each.props.testID === 'wrapped');
    expect(node).toBeDefined();
    expect(box.current).toBe(node?.handle);
  } finally {
    unmount(root);
  }
  expect(box.current).toBeNull();
});
