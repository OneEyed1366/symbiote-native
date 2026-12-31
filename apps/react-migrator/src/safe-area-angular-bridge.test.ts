// The contexts and hooks of the GENERATED Angular safe-area, run in a real injection context
import '@angular/compiler';
import { Injector, runInInjectionContext, signal } from '@angular/core';
import type { Provider, Signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
import { NO_INSETS_ERROR } from '../fixtures/safe-area-context/expected/core';
import type { ICornerAdaptedInsets, IEdgeInsets, IRect } from '../fixtures/safe-area-context/expected/core';
import { buildSafeAreaAngular } from './safe-area-angular-build';

type IBridge<TValue> = {
  provide: (factory: () => Signal<TValue | null>) => Provider;
  read: () => Signal<TValue | null>;
};
type IPortedContexts = {
  SafeAreaInsetsContext: IBridge<IEdgeInsets>;
  SafeAreaFrameContext: IBridge<IRect>;
  SafeAreaCornerAdaptedInsetsContext: IBridge<ICornerAdaptedInsets>;
  injectSafeAreaInsets: (options?: { cornerAdaptation?: 'vertical' | 'horizontal' }) => Signal<IEdgeInsets>;
  injectSafeAreaFrame: () => Signal<IRect>;
};

const BUILT = buildSafeAreaAngular('safe-area-context-hooks');
const port: IPortedContexts = await import(/* @vite-ignore */ `${BUILT}/index.js`);
const { SafeAreaCornerAdaptedInsetsContext, SafeAreaFrameContext, SafeAreaInsetsContext } = port;
const { injectSafeAreaFrame, injectSafeAreaInsets } = port;

const PORTRAIT: IEdgeInsets = { top: 47, right: 0, bottom: 34, left: 0 };
const LANDSCAPE: IEdgeInsets = { top: 0, right: 47, bottom: 21, left: 47 };
const CORNER: ICornerAdaptedInsets = {
  vertical: { top: 59, right: 0, bottom: 40, left: 0 },
  horizontal: { top: 0, right: 59, bottom: 21, left: 59 },
};
const FRAME: IRect = { x: 0, y: 0, width: 390, height: 844 };

// The reader sits below the providing injector, as a React consumer sits below its Provider
function inject<TValue>(providers: Provider[], read: () => TValue): TValue {
  const parent = Injector.create({ providers });
  return runInInjectionContext(Injector.create({ providers: [], parent }), read);
}

describe('the Angular twin of useSafeAreaInsets', () => {
  it('reads the insets and the frame the providers give', () => {
    const providers = [
      SafeAreaInsetsContext.provide(() => signal(PORTRAIT)),
      SafeAreaFrameContext.provide(() => signal(FRAME)),
    ];

    expect(inject(providers, () => injectSafeAreaInsets())()).toEqual(PORTRAIT);
    expect(inject(providers, () => injectSafeAreaFrame())()).toEqual(FRAME);
  });

  it('follows the provided signal when its insets change', () => {
    const insets = signal<IEdgeInsets | null>(PORTRAIT);
    const read = inject([SafeAreaInsetsContext.provide(() => insets)], () =>
      injectSafeAreaInsets(),
    );

    insets.set(LANDSCAPE);

    expect(read()).toEqual(LANDSCAPE);
  });

  it('takes the corner-adapted insets for the asked axis', () => {
    const providers = [
      SafeAreaInsetsContext.provide(() => signal(PORTRAIT)),
      SafeAreaCornerAdaptedInsetsContext.provide(() => signal(CORNER)),
    ];
    const read = inject(providers, () => injectSafeAreaInsets({ cornerAdaptation: 'vertical' }));

    expect(read()).toEqual(CORNER.vertical);
  });

  it('falls back to the regular insets without a corner provider', () => {
    const read = inject([SafeAreaInsetsContext.provide(() => signal(PORTRAIT))], () =>
      injectSafeAreaInsets({ cornerAdaptation: 'vertical' }),
    );

    expect(read()).toEqual(PORTRAIT);
  });

  it('does not read what its own injector provides, as a React component does not', () => {
    const injector = Injector.create({
      providers: [SafeAreaInsetsContext.provide(() => signal(PORTRAIT))],
    });

    // The signal holds the context's default, as `useContext` returns it with no Provider above
    expect(runInInjectionContext(injector, () => SafeAreaInsetsContext.read())()).toBeNull();
  });

  // A template reads while it renders. A consumer that never reads gets no error
  it('throws at the first read without a provider, where React throws at render', () => {
    const read = inject([], () => injectSafeAreaInsets());

    expect(() => read()).toThrow(new Error(NO_INSETS_ERROR));
  });
});
