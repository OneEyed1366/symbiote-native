import { createComponent, createSignal } from 'solid-js';
import { expect, it } from 'vitest';
import { mount, unmount } from '@symbiote-native/solid';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import { typecheckPort } from '../oracle/typecheck';
import { portSource, statusOf } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';
import '../slow-compile.fixture';

const port = portSource(
  'typed-memo-ref',
  {
    'index.tsx': `
    import { useMemo, useRef } from 'react';
    import { View } from 'react-native';
    type Events = { label: string };
    export function Detector({ label }: Events) {
      const events: Events = useMemo(() => ({ label }), [label]);
      const initial = useRef(events);
      return <View testID={initial.current.label} accessibilityLabel={events.label} />;
    }`,
  },
  PORT_TARGET.solid,
);

it('accepts an explicit memo result type', () => {
  expect(statusOf(port, 'Detector')).toBe('ported');
  expect(typecheckPort(port.outDir, PORT_TARGET.solid)).toEqual([]);
});

it('snapshots the memo in the ref while later reads follow props', async () => {
  const fabric = installRecordingFabric();
  const { Detector } = await import(
    /* @vite-ignore */ `${port.outDir}/index.tsx`
  );
  const [label, setLabel] = createSignal('first');
  const root = 91_646;
  try {
    mount(root, () =>
      createComponent(Detector, {
        get label() {
          return label();
        },
      }),
    );
    setLabel('next');
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(
      fabric.find(node => node.props.accessibilityLabel === 'next')?.props
        .testID,
    ).toBe('first');
  } finally {
    unmount(root);
  }
});
