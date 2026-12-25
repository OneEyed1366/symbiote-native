import { expect, it } from 'vitest';
import { createElement } from '@symbiote-native/engine';
import { installRecordingFabric } from '@symbiote-native/test-utils';
import '../slow-compile.fixture';
import { typecheckPort } from '../oracle/typecheck';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';

const source = `
  import { Children as Kids, type ReactElement, type ComponentType } from 'react';
  export function childName(children: unknown) {
    const { type } = Kids.only(children) as ReactElement<unknown, string | ComponentType<unknown>>;
    return typeof type === 'string' ? type : type.displayName ?? type.name ?? 'Unknown';
  }`;

it.each([PORT_TARGET.solid, PORT_TARGET.svelte, PORT_TARGET.angular])(
  'reads the type of a single child without losing its host identity in %s',
  async target => {
    const port = portSource(
      `only-type-${target}`,
      { 'index.ts': source },
      target,
    );
    const { childName } = await import(
      /* @vite-ignore */ `${port.outDir}/index.ts`
    );
    const { drawData } = await import(
      /* @vite-ignore */ `${port.outDir}/ported-component.ts`
    );
    installRecordingFabric();
    const node = createElement('view');
    expect(childName(node)).toBe(node.component);
    const type = { displayName: 'Custom', name: 'Fallback' };
    expect(childName(drawData({ type, props: {} }))).toBe('Custom');
    expect(() => childName([])).toThrow(
      'React.Children.only expected to receive a single React element child.',
    );
    expect(typecheckPort(port.outDir, target)).toEqual([]);
  },
);
