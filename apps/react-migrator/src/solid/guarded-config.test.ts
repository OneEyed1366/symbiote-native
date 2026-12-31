import { join } from 'node:path';
import { createRoot, createSignal } from 'solid-js';
import { expect, it } from 'vitest';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from '../port/rules-harness';
import { PORT_TARGET } from '../port/targets';

const port = portSource(
  'solid-guarded-config',
  {
    'index.tsx': `
import { View } from 'react-native';
type Event = { mapping: string };
type Config = { enabled: boolean; update?: Event | (() => void) };
function isEvent(value: Config['update']): value is Event {
  return typeof value === 'object' && value !== null;
}
function consume(value: Event): string { return value.mapping; }
export function useConfig(config: Config) {
  let value = 'none';
  if (config.enabled && isEvent(config.update)) value = consume(config.update);
  return value;
}
export function Example(props: { config: Config }) {
  const value = useConfig(props.config);
  return <View testID={value} />;
}
`,
  },
  PORT_TARGET.solid,
);

it('narrows the current configuration on both mobile platforms', () => {
  for (const platform of ['ios', 'android'] as const) {
    expect(
      typecheckPort(port.outDir, PORT_TARGET.solid, {}, { platform }),
    ).toEqual([]);
  }
});

it('uses the latest configuration when the derived hook updates', async () => {
  const module = await import(
    /* @vite-ignore */ join(port.outDir, 'index.tsx')
  );
  createRoot(dispose => {
    try {
      const [config, setConfig] = createSignal<{
        enabled: boolean;
        update?: { mapping: string };
      }>({ enabled: true, update: { mapping: 'first' } });
      const result = module.useConfig(config);
      expect(result()).toBe('first');
      setConfig({ enabled: false });
      expect(result()).toBe('none');
      setConfig({ enabled: true, update: { mapping: 'second' } });
      expect(result()).toBe('second');
    } finally {
      dispose();
    }
  });
});
