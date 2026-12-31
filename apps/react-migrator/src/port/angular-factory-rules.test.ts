// A `Context.Consumer` export and a HOC, ported to Angular, built as an app builds it and mounted
import '@angular/compiler';
import { Component, Input, ViewChild, signal } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mount, registerComposedComponent, unmount, SYMBIOTE_ELEMENTS } from '@symbiote-native/angular';
import { createLiveTree, installRecordingFabric } from '@symbiote-native/test-utils';
import { buildAngularPort } from '../angular/aot-build';
import { PORT_TARGET } from './port-package';
import { portSource, statusOf } from './rules-harness';

const STORE = [
  "import * as React from 'react';",
  "export const ValueContext = React.createContext('none');",
  'export const ValueConsumer = ValueContext.Consumer;',
  'export function useValue(): string {',
  '  return React.useContext(ValueContext);',
  '}',
].join('\n');

// The shape of `withSafeAreaInsets`, plus two it has no rule for
const FACTORIES = [
  "import * as React from 'react';",
  "import { useValue } from './store';",
  'export function withValue<T>(Wrapped: React.ComponentType<T & { value: string }>) {',
  '  return React.forwardRef<unknown, T>((props, ref) => {',
  '    const value = useValue();',
  '    return <Wrapped {...props} value={value} ref={ref} />;',
  '  });',
  '}',
  'export function withDefault<T>(Wrapped: React.ComponentType<T>) {',
  "  return (props: T) => <Wrapped value={'a'} {...props} />;",
  '}',
  'export function withNothing(Wrapped: React.ComponentType<{ value: string }>) {',
  "  return () => <Wrapped value={'a'} />;",
  '}',
  'export function withTitle(Wrapped: React.ComponentType<{ title: string }>) {',
  '  return (props: { title: string }) => <Wrapped {...props} title={props.title.trim()} />;',
  '}',
  'export function withOther(Wrapped: React.ComponentType) {',
  '  return (props: object) => <Fallback {...props} />;',
  '}',
].join('\n');

const ported = portSource(
  'angular-factory',
  { 'index.ts': "export * from './store';\nexport * from './factories';\n", 'store.ts': STORE, 'factories.tsx': FACTORIES },
  PORT_TARGET.angular,
);
const aotDir = `${ported.outDir}-aot`;
const isPorted = [statusOf(ported, 'ValueConsumer'), statusOf(ported, 'withValue')].every(each => each === 'ported');
if (isPorted) buildAngularPort(ported.outDir, ['index.ts'], aotDir);
const { ValueContext, ValueConsumer, WithValue } = isPorted
  ? await import(/* @vite-ignore */ `${aotDir}/index.js`)
  : { ValueContext: { provide: () => [] }, ValueConsumer: class {}, WithValue: class {} };

const ROOT_TAG = 90_622;
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);
const provided = signal('first');

@Component({
  selector: 'value-panel',
  standalone: true,
  imports: [SYMBIOTE_ELEMENTS],
  template: `<text>{{ title }}:{{ value }}</text>`,
})
class ValuePanel {
  @Input() title = '';
  @Input() value = '';
}

// The consumer and the HOC sit in a child, which reads what its parent provides
@Component({
  selector: 'consumer-screen',
  standalone: true,
  imports: [ValueConsumer, SYMBIOTE_ELEMENTS],
  template: `<ValueConsumer><ng-template let-value><text>{{ value }}</text></ng-template></ValueConsumer>`,
})
class ConsumerScreen {}

@Component({
  selector: 'factory-screen',
  standalone: true,
  imports: [WithValue],
  template: `<WithValue [component]="panel" [inputs]="{ title: 'a' }" />`,
})
class FactoryScreen {
  readonly panel = ValuePanel;
  @ViewChild(WithValue) wrapper?: { instance: unknown };
}

let factoryScreen: FactoryScreen | undefined;

@Component({
  selector: 'consumer-app',
  standalone: true,
  imports: [ConsumerScreen],
  providers: [ValueContext.provide(() => provided)],
  template: `<consumer-screen />`,
})
class ConsumerApp {}

@Component({
  selector: 'factory-app',
  standalone: true,
  imports: [FactoryScreen],
  providers: [ValueContext.provide(() => provided)],
  template: `<factory-screen />`,
})
class FactoryApp {
  @ViewChild(FactoryScreen) set screen(screen: FactoryScreen) {
    factoryScreen = screen;
  }
}

const SELECTORS = ['value-panel', 'consumer-screen', 'factory-screen', 'consumer-app', 'factory-app'];
for (const selector of SELECTORS) registerComposedComponent(selector);

const tick = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

async function show(app: Parameters<typeof mount>[1]): Promise<void> {
  mount(ROOT_TAG, app);
  await tick();
  await tick();
}

const painted = (): string => live.serialize(live.appRoot());

beforeEach(() => {
  fabric.reset();
  provided.set('first');
});
afterEach(() => unmount(ROOT_TAG));

describe('the Angular port of a `Context.Consumer` export', () => {
  it('hands the provided value to the template the app passes', async () => {
    await show(ConsumerApp);

    expect(statusOf(ported, 'ValueConsumer')).toBe('ported');
    expect(painted()).toBe('#surface(RCTText(RCTRawText "first"))');
  });

  it('follows a later value', async () => {
    await show(ConsumerApp);
    provided.set('second');
    await tick();

    expect(painted()).toBe('#surface(RCTText(RCTRawText "second"))');
  });
});

describe('the Angular port of a component factory', () => {
  it('renders the component it is handed with its inputs and the value of the hook', async () => {
    await show(FactoryApp);

    expect(statusOf(ported, 'withValue')).toBe('ported');
    expect(painted()).toContain('RCTRawText "a:first"');
  });

  it('hands the wrapped component a later value', async () => {
    await show(FactoryApp);
    provided.set('second');
    await tick();
    await tick();

    expect(painted()).toContain('RCTRawText "a:second"');
  });

  // Where React's forwarded ref went
  it('reaches the wrapped component as `instance`', async () => {
    await show(FactoryApp);

    expect(factoryScreen?.wrapper?.instance).toBeInstanceOf(ValuePanel);
  });

  // In JSX a later spread wins over an earlier attribute, so `inputs` would have to win too
  it('refuses a factory whose own attribute the caller can override', () => {
    expect(statusOf(ported, 'withDefault')).toContain('hands its props on first');
  });

  it('refuses a factory that hands no props on', () => {
    expect(statusOf(ported, 'withNothing')).toContain('hands its props on first');
  });

  // The static class gets the caller's inputs as one bag, so no code of the factory can read one
  it('refuses a factory that reads its props', () => {
    expect(statusOf(ported, 'withTitle')).toContain('reads its props');
  });

  it('refuses a factory that renders another component than the one it takes', () => {
    expect(statusOf(ported, 'withOther')).toContain('another component than the one it takes');
  });
});
