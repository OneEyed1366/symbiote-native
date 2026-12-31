// General rules of the Angular target, each on the smallest package that shows it
import '@angular/compiler';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import type { Provider, Signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
import { PORT_STATUS } from './ledger';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const HOOKS = [
  "import * as React from 'react';",
  "export const ThemeContext = React.createContext('light');",
  'export function useTheme(): string {',
  '  return React.useContext(ThemeContext);',
  '}',
  'export const AccentContext = React.createContext<string | null>(null);',
  'export function useAccent(isAccented: boolean): string {',
  '  const accent = React.useContext(isAccented ? AccentContext : ThemeContext);',
  "  if (accent == null) throw new Error('no accent');",
  '  return accent;',
  '}',
  'export const useCounter = (start: number) => {',
  '  const [count, setCount] = React.useState(start);',
  '  const bump = React.useCallback(() => setCount((value) => value + 1), []);',
  '  return { count, bump };',
  '};',
].join('\n');

type IPortedHooks = {
  ThemeContext: { provide: (factory: () => Signal<string>) => Provider };
  injectTheme: () => Signal<string>;
  injectAccent: (isAccented: boolean) => Signal<string>;
  injectCounter: (start: number) => Signal<{ count: number; bump: () => void }>;
};

async function portedHooks(): Promise<IPortedHooks> {
  const files = { 'index.ts': "export * from './hooks';\n", 'hooks.ts': HOOKS };
  const { outDir } = portSource('angular-hooks', files, PORT_TARGET.angular);
  const port: IPortedHooks = await import(/* @vite-ignore */ `${outDir}/index.ts`);
  return port;
}

// A reader sits below the providing injector, as a React consumer sits below its Provider
const below = (providers: Provider[]): Injector =>
  Injector.create({ providers: [], parent: Injector.create({ providers }) });

describe('the Angular port of a context and the hooks over it', () => {
  it('reads the provided value through a signal, under the inject name', async () => {
    const port = await portedHooks();
    const reader = below([port.ThemeContext.provide(() => signal('dark'))]);

    expect(runInInjectionContext(reader, () => port.injectTheme())()).toBe('dark');
  });

  it("reads createContext's default with no Provider above", async () => {
    const port = await portedHooks();

    expect(runInInjectionContext(below([]), () => port.injectTheme())()).toBe('light');
  });

  // Read after the context is gone: an `inject` left inside the `computed` would fail here
  it('injects a conditionally chosen context while the injection context is there', async () => {
    const port = await portedHooks();

    const plain = runInInjectionContext(below([]), () => port.injectAccent(false));
    const accented = runInInjectionContext(below([]), () => port.injectAccent(true));

    expect(plain()).toBe('light');
    expect(() => accented()).toThrow('no accent');
  });

  it('reruns what reads a state its updater writes', async () => {
    const port = await portedHooks();
    const counter = runInInjectionContext(below([]), () => port.injectCounter(1));

    counter().bump();

    expect(counter().count).toBe(2);
  });

  // Only a plain `export const X = Ctx.Consumer` names a class that can be written ahead
  it('refuses a Context.Consumer read at run time, where ngc compiles no class', () => {
    const source = [HOOKS, 'export const pickConsumer = () => ThemeContext.Consumer;'].join('\n');
    const ported = portSource('angular-consumer', { 'index.ts': source }, PORT_TARGET.angular);

    expect(statusOf(ported, 'pickConsumer')).toBe('context member Consumer has no rule');
    expect(statusOf(ported, 'useTheme')).toBe(PORT_STATUS.ported);
  });
});
