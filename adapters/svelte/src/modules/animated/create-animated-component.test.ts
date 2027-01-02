import { execFileSync } from 'node:child_process';
import type { Component, ComponentProps } from 'svelte';
import { describe, expect, it } from 'vitest';
import { AnimatedNode } from '@symbiote-native/engine';
declare const Animated: typeof import('./index').Animated;

type IRequiredProps = {
  id: string;
};

function acceptsRequiredProps(
  component: Component<
    { id: string; count?: number },
    { focus(): void },
    'id'
  > & { label: string },
  defaultBindings: Component<IRequiredProps>,
  node: AnimatedNode,
): void {
  Animated.createAnimatedComponent(defaultBindings);
  const wrapped = Animated.createAnimatedComponent(component);
  const props: ComponentProps<typeof wrapped> = { id: node, count: node };
  const regularProps: ComponentProps<typeof wrapped> = { id: 'one', count: 1 };
  void [wrapped, props, regularProps];
}
void acceptsRequiredProps;

describe('animated Svelte components', () => {
  it('accepts required props, animated values and component statics', () => {
    expect(() =>
      execFileSync(
        'pnpm',
        [
          'exec',
          'tsc',
          '--noEmit',
          '-p',
          'adapters/svelte/src/modules/animated/tsconfig.test.json',
        ],
        {
          cwd: process.cwd(),
          encoding: 'utf8',
          stdio: 'pipe',
        },
      ),
    ).not.toThrow();
  });
});
