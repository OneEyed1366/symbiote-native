// The GENERATED Angular port of upstream safe-area, built as an app builds it, vs the React tree
import '@angular/compiler';
import { Component, ElementRef, Input, ViewChild, computed } from '@angular/core';
import type { Signal, Type } from '@angular/core';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SYMBIOTE_ELEMENTS, mount, registerComposedComponent, unmount } from '@symbiote-native/angular';
import { registerRules, setNativeViewConfigSource } from '@symbiote-native/engine';
import { createLiveTree, installRecordingFabric, payloadOf } from '@symbiote-native/test-utils';
import {
  SAFE_AREA_CORNER,
  SAFE_AREA_INITIAL_INSETS,
  SAFE_AREA_LISTENER,
  SAFE_AREA_REF,
  SAFE_AREA_SCREEN,
  cornerLabel,
  viewNameOf,
} from '../fixtures/safe-area-context/scenarios';
import type { IEdgeInsets, IRect } from '../fixtures/safe-area-context/expected/core';
import { buildSafeAreaAngular } from './safe-area-angular-build';

const BUILT = buildSafeAreaAngular('safe-area-context-runtime');

type IRefTarget = { nativeElement: unknown };
type IPortedSafeArea = {
  injectSafeAreaInsets: (options?: { cornerAdaptation: 'vertical' | 'horizontal' }) => Signal<IEdgeInsets>;
  injectSafeAreaFrame: () => Signal<IRect>;
  SafeAreaConsumer: Type<unknown>;
  SafeAreaListener: Type<unknown>;
  SafeAreaProvider: Type<IRefTarget>;
  SafeAreaView: Type<IRefTarget>;
  WithSafeAreaInsets: Type<{ instance: unknown }>;
};

// From the build: a context token of a source module is not the token the port provides
const port: IPortedSafeArea = await import(/* @vite-ignore */ `${BUILT}/index.js`);
const { injectSafeAreaFrame, injectSafeAreaInsets } = port;
const { SafeAreaConsumer, SafeAreaProvider, SafeAreaView, WithSafeAreaInsets } = port;
const { SafeAreaListener } = port;

const ROOT_TAG = 90_620;
const PROVIDER_VIEW = 'RNCSafeAreaProvider';
const fabric = installRecordingFabric();
const live = createLiveTree(fabric);

setNativeViewConfigSource(name =>
  name === PROVIDER_VIEW
    ? { directEventTypes: { topInsetsChange: { registrationName: 'onInsetsChange' } } }
    : undefined,
);

const INSETS: IEdgeInsets = { top: 47, right: 0, bottom: 34, left: 0 };
const FRAME: IRect = { x: 0, y: 0, width: 390, height: 844 };
const METRICS = { insets: INSETS, frame: FRAME };
const PORT = [SafeAreaConsumer, SafeAreaProvider, SafeAreaView, WithSafeAreaInsets];

let renders = 0;
let app: unknown;
// An app component hands itself out, since `mount` returns the surface and not the instance
const remember = (instance: unknown): void => {
  app = instance;
};

@Component({
  selector: 'insets-probe',
  standalone: true,
  imports: [SYMBIOTE_ELEMENTS],
  template: `<text>{{ label() }}</text>`,
})
class InsetsProbe {
  private readonly insets = injectSafeAreaInsets();
  private readonly frame = injectSafeAreaFrame();
  readonly label = computed(() => {
    renders += 1;
    return `top=${this.insets().top} w=${this.frame().width}`;
  });
}

@Component({
  selector: 'labelled-probe',
  standalone: true,
  imports: [SYMBIOTE_ELEMENTS],
  template: `<text #text>hoc top={{ insets.top }} label={{ label }}</text>`,
})
class Labelled {
  @Input() insets!: IEdgeInsets;
  @Input() label!: string;
  @ViewChild('text', { read: ElementRef }) text?: ElementRef<unknown>;
}

const IMPORTS = [...PORT, InsetsProbe, SYMBIOTE_ELEMENTS];

@Component({
  selector: 'mounted-app',
  standalone: true,
  imports: IMPORTS,
  template: `
    <SafeAreaProvider [initialMetrics]="metrics">
      <ng-template><insets-probe /></ng-template>
    </SafeAreaProvider>
  `,
})
class MountedApp {
  readonly metrics = METRICS;
}

@Component({
  selector: 'nested-app',
  standalone: true,
  imports: IMPORTS,
  template: `
    <SafeAreaProvider [initialMetrics]="metrics">
      <ng-template>
        <SafeAreaProvider>
          <ng-template><insets-probe /></ng-template>
        </SafeAreaProvider>
      </ng-template>
    </SafeAreaProvider>
  `,
})
class NestedApp {
  readonly metrics = METRICS;
}

@Component({
  selector: 'consumer-app',
  standalone: true,
  imports: IMPORTS,
  template: `
    <SafeAreaProvider [initialMetrics]="metrics">
      <ng-template>
        <SafeAreaConsumer>
          <ng-template let-insets><text>consumer top={{ insets?.top }}</text></ng-template>
        </SafeAreaConsumer>
      </ng-template>
    </SafeAreaProvider>
  `,
})
class ConsumerApp {
  readonly metrics = METRICS;
}

@Component({
  selector: 'hoc-app',
  standalone: true,
  imports: IMPORTS,
  template: `
    <SafeAreaProvider [initialMetrics]="metrics">
      <ng-template><WithSafeAreaInsets [component]="wrapped" [inputs]="inputs" /></ng-template>
    </SafeAreaProvider>
  `,
})
class HocApp {
  readonly metrics = METRICS;
  readonly wrapped = Labelled;
  readonly inputs = { label: 'a' };
  @ViewChild(WithSafeAreaInsets) hoc?: InstanceType<typeof WithSafeAreaInsets>;
  constructor() {
    remember(this);
  }
}

@Component({
  selector: 'view-app',
  standalone: true,
  imports: IMPORTS,
  template: `
    <SafeAreaProvider [initialMetrics]="metrics">
      <ng-template><SafeAreaView><text>inside</text></SafeAreaView></ng-template>
    </SafeAreaProvider>
  `,
})
class ViewApp {
  readonly metrics = METRICS;
}

@Component({
  selector: 'attributes-app',
  standalone: true,
  imports: IMPORTS,
  template: `
    <SafeAreaProvider [initialMetrics]="metrics">
      <ng-template>
        <SafeAreaView class="safe-pad" pointerEvents="none" [edges]="edges" />
      </ng-template>
    </SafeAreaProvider>
  `,
})
class AttributesApp {
  readonly metrics = METRICS;
  readonly edges = ['top'] as const;
}

@Component({
  selector: 'toggled-class-app',
  standalone: true,
  imports: IMPORTS,
  template: `
    <SafeAreaProvider [initialMetrics]="metrics">
      <ng-template><SafeAreaView [class.safe-pad]="isPadded" /></ng-template>
    </SafeAreaProvider>
  `,
})
class ToggledClassApp {
  readonly metrics = METRICS;
  readonly isPadded = true;
}

@Component({
  selector: 'view-props-app',
  standalone: true,
  imports: IMPORTS,
  template: `
    <SafeAreaProvider [initialMetrics]="metrics">
      <ng-template><SafeAreaView mode="margin" cornerAdaptation="vertical" /></ng-template>
    </SafeAreaProvider>
  `,
})
class ViewPropsApp {
  readonly metrics = METRICS;
}

@Component({
  selector: 'ref-app',
  standalone: true,
  imports: IMPORTS,
  template: `
    <SafeAreaProvider [initialMetrics]="metrics">
      <ng-template><SafeAreaView /></ng-template>
    </SafeAreaProvider>
  `,
})
class RefApp {
  readonly metrics = METRICS;
  @ViewChild(SafeAreaProvider) provider?: InstanceType<typeof SafeAreaProvider>;
  @ViewChild(SafeAreaView) view?: InstanceType<typeof SafeAreaView>;
  constructor() {
    remember(this);
  }
}

@Component({
  selector: 'corner-probe',
  standalone: true,
  imports: [SYMBIOTE_ELEMENTS],
  template: `<text>{{ label() }}</text>`,
})
class CornerProbe {
  private readonly plain = injectSafeAreaInsets();
  private readonly vertical = injectSafeAreaInsets({ cornerAdaptation: 'vertical' });
  private readonly horizontal = injectSafeAreaInsets({ cornerAdaptation: 'horizontal' });
  readonly label = computed(() => cornerLabel(this.plain(), this.vertical(), this.horizontal()));
}

@Component({
  selector: 'corner-app',
  standalone: true,
  imports: [SafeAreaProvider, CornerProbe],
  template: `
    <SafeAreaProvider [initialMetrics]="metrics">
      <ng-template><corner-probe /></ng-template>
    </SafeAreaProvider>
  `,
})
class CornerApp {
  readonly metrics = SAFE_AREA_CORNER.metrics;
}

@Component({
  selector: 'initial-insets-app',
  standalone: true,
  imports: [SafeAreaProvider, CornerProbe],
  template: `
    <SafeAreaProvider [initialSafeAreaInsets]="initial">
      <ng-template><corner-probe /></ng-template>
    </SafeAreaProvider>
  `,
})
class InitialInsetsApp {
  readonly initial = SAFE_AREA_INITIAL_INSETS;
}

const changes: unknown[] = [];

@Component({
  selector: 'listener-app',
  standalone: true,
  imports: [SafeAreaListener, SYMBIOTE_ELEMENTS],
  template: `
    <SafeAreaListener [onChange]="record" pointerEvents="none">
      <text>listening</text>
    </SafeAreaListener>
  `,
})
class ListenerApp {
  readonly record = (data: unknown): void => void changes.push(data);
}

// The test's own components, which Vitest does not build: the port's register through the build
for (const selector of [
  'insets-probe',
  'labelled-probe',
  'mounted-app',
  'nested-app',
  'consumer-app',
  'hoc-app',
  'view-app',
  'attributes-app',
  'toggled-class-app',
  'view-props-app',
  'ref-app',
  'corner-probe',
  'corner-app',
  'initial-insets-app',
  'listener-app',
]) {
  registerComposedComponent(selector);
}

const tick = (): Promise<void> => new Promise(resolve => setTimeout(resolve, 0));

async function render(root: Type<unknown>): Promise<void> {
  mount(ROOT_TAG, root);
  await tick();
  await tick();
}

const screen = (): string => live.serialize(live.appRoot());

function viewPayload(viewName: string): Record<string, unknown> {
  const view = fabric.find(each => each.viewName === viewName);
  if (!view) throw new Error(`no ${viewName} was created`);
  return payloadOf(view.handle);
}

async function fireInsets(nativeEvent: Record<string, unknown>): Promise<void> {
  const target = fabric.find(each => each.viewName === PROVIDER_VIEW)?.instanceHandle;
  if (typeof target !== 'object' || target === null) {
    throw new Error(`no ${PROVIDER_VIEW} was created`);
  }
  fabric.fireEvent(target, 'topInsetsChange', nativeEvent);
  await tick();
  await tick();
}

beforeEach(() => {
  fabric.reset();
  renders = 0;
  app = undefined;
});
afterEach(() => unmount(ROOT_TAG));

describe('the Angular safe-area against the upstream React tree', () => {
  it('paints what upstream paints on mount', async () => {
    await render(MountedApp);

    expect(screen()).toBe(SAFE_AREA_SCREEN.mounted);
  });

  it('paints what upstream paints after a native insets event', async () => {
    await render(MountedApp);

    await fireInsets({ insets: { ...INSETS, top: 59 }, frame: { ...FRAME, width: 430 } });

    expect(screen()).toBe(SAFE_AREA_SCREEN.afterInsetsEvent);
  });

  it('keeps the frame when an event carries none, as upstream', async () => {
    await render(MountedApp);

    await fireInsets({ insets: { ...INSETS, top: 59 } });

    expect(screen()).toBe(SAFE_AREA_SCREEN.afterFramelessEvent);
  });

  it('does not repaint when the same insets and frame arrive again, as upstream', async () => {
    await render(MountedApp);
    const afterMount = renders;

    await fireInsets({ insets: { ...INSETS }, frame: { ...FRAME } });

    expect(renders).toBe(afterMount);
  });

  it('lets a nested Provider inherit its parent metrics, as upstream', async () => {
    await render(NestedApp);

    expect(screen()).toBe(SAFE_AREA_SCREEN.nested);
  });

  it('gives each axis its corner insets, and the regular ones to an axis without them', async () => {
    await render(CornerApp);

    expect(screen()).toBe(SAFE_AREA_SCREEN.cornerMounted);
  });

  it('repaints the corner readers on an event that carries corner insets', async () => {
    await render(CornerApp);

    await fireInsets(SAFE_AREA_CORNER.cornerEvent);

    expect(screen()).toBe(SAFE_AREA_SCREEN.cornerAfterEvent);
  });

  it('moves both axes with the regular insets on an event without corner ones', async () => {
    await render(CornerApp);

    await fireInsets(SAFE_AREA_CORNER.plainEvent);

    expect(screen()).toBe(SAFE_AREA_SCREEN.cornerAfterPlainEvent);
  });

  it('starts every axis from `initialSafeAreaInsets` with no metrics, as upstream', async () => {
    await render(InitialInsetsApp);

    expect(screen()).toBe(SAFE_AREA_SCREEN.fromInitialInsets);
  });

  it('paints what SafeAreaListener is given as children, with no Provider above', async () => {
    await render(ListenerApp);

    expect(screen()).toBe(SAFE_AREA_SCREEN.listener);
  });

  it('hands `onChange` of SafeAreaListener the insets and the frame of each event', async () => {
    changes.length = 0;
    await render(ListenerApp);

    await fireInsets(SAFE_AREA_LISTENER.event);

    expect(changes).toEqual([SAFE_AREA_LISTENER.change]);
  });

  it('fills the screen with SafeAreaListener and hands its view props on', async () => {
    await render(ListenerApp);

    expect(viewPayload(PROVIDER_VIEW)).toMatchObject({ flex: 1, pointerEvents: 'none' });
  });

  it('hands the insets to a Consumer through its template, as upstream', async () => {
    await render(ConsumerApp);

    expect(screen()).toBe(SAFE_AREA_SCREEN.consumer);
  });

  it('hands the insets to a component wrapped by WithSafeAreaInsets, beside its own inputs', async () => {
    await render(HocApp);

    expect(screen()).toBe(SAFE_AREA_SCREEN.withInsets);
  });

  it('paints what SafeAreaView is given as children inside its native view, as upstream', async () => {
    await render(ViewApp);

    expect(screen()).toBe(SAFE_AREA_SCREEN.viewChildren);
  });

  it('commits all four edges when SafeAreaView gets an array, as upstream', async () => {
    await render(AttributesApp);

    expect(viewPayload('RNCSafeAreaView')).toMatchObject({
      edges: { top: 'additive', right: 'off', bottom: 'off', left: 'off' },
    });
  });

  it('hands a class and a view prop on to the native view, as the rest spread does', async () => {
    registerRules([
      { tokens: ['safe-pad'], specificity: [0, 1, 0], order: 0, style: { backgroundColor: 'black' } },
    ]);

    await render(AttributesApp);

    expect(viewPayload('RNCSafeAreaView')).toMatchObject({
      backgroundColor: 'black',
      pointerEvents: 'none',
    });
  });

  it('hands a toggled class on to the native view', async () => {
    registerRules([
      { tokens: ['safe-pad'], specificity: [0, 1, 0], order: 0, style: { backgroundColor: 'black' } },
    ]);

    await render(ToggledClassApp);

    expect(viewPayload('RNCSafeAreaView')).toMatchObject({ backgroundColor: 'black' });
  });

  it('hands the native view the props only SafeAreaView takes', async () => {
    await render(ViewPropsApp);

    expect(viewPayload('RNCSafeAreaView')).toMatchObject({
      mode: 'margin',
      cornerAdaptation: 'vertical',
    });
  });

  it('hands a caller the native view of SafeAreaView and of SafeAreaProvider', async () => {
    await render(RefApp);

    const refs = app instanceof RefApp ? [app.provider, app.view] : [];

    expect(refs.map(each => viewNameOf(each?.nativeElement))).toEqual([
      SAFE_AREA_REF.provider,
      SAFE_AREA_REF.view,
    ]);
  });

  it('hands a caller the wrapped component of WithSafeAreaInsets, and so its view', async () => {
    await render(HocApp);

    const wrapped = app instanceof HocApp ? app.hoc?.instance : undefined;

    expect(wrapped).toBeInstanceOf(Labelled);
    const text = wrapped instanceof Labelled ? wrapped.text?.nativeElement : undefined;
    expect(viewNameOf(text)).toBe(SAFE_AREA_REF.wrapped);
  });
});
