import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Component, Input, ViewChild, type OnDestroy } from '@angular/core';
import { describe, expect, it } from 'vitest';
import {
  mount,
  registerComposedComponent,
  unmount,
} from '@symbiote-native/angular';
import {
  createLiveTree,
  installRecordingFabric,
} from '@symbiote-native/test-utils';
import { buildAngularPort } from '../../angular/aot-build';
import { portSource, statusOf } from '../rules-harness';
import { PORT_TARGET } from '../targets';

const REAL_CREATE_NATIVE_WRAPPER = resolve(
  __dirname,
  '../../../node_modules/react-native-gesture-handler/src/handlers/createNativeWrapper.tsx',
);

const NATIVE_VIEW_GESTURE_HANDLER = `
  import React from 'react';
  export interface NativeViewGestureHandlerProps {
    enabled?: boolean;
    hitSlop?: number;
    testID?: string;
    shouldActivateOnStart?: boolean;
    disallowInterruption?: boolean;
  }
  export const nativeViewProps = [
    'enabled',
    'hitSlop',
    'testID',
    'shouldActivateOnStart',
    'disallowInterruption',
  ] as const;
  export function NativeViewGestureHandler(
    props: NativeViewGestureHandlerProps & { children?: React.ReactNode; ref?: React.Ref<unknown> },
  ) {
    return <>{props.children}</>;
  }
`;

const LIVE_OUTER_HANDLER = `
  import { Component, Input } from '@angular/core';
  export interface NativeViewGestureHandlerProps {
    enabled?: boolean;
    hitSlop?: number;
    testID?: string;
    shouldActivateOnStart?: boolean;
    disallowInterruption?: boolean;
  }
  export const nativeViewProps = [
    'enabled',
    'hitSlop',
    'testID',
    'shouldActivateOnStart',
    'disallowInterruption',
  ] as const;
  @Component({
    selector: 'NativeViewGestureHandler',
    standalone: true,
    template: '<ng-content />',
  })
  export class NativeViewGestureHandler {
    @Input() enabled?: boolean;
    @Input() hitSlop?: number;
    @Input() testID?: string;
    @Input() shouldActivateOnStart?: boolean;
    @Input() disallowInterruption?: boolean;
    handlerTag = 42;
  }
`;

describe('Angular port of handlers/createNativeWrapper', () => {
  it('ports the real gesture-handler handlers/createNativeWrapper.tsx without refusing', () => {
    const source = readFileSync(REAL_CREATE_NATIVE_WRAPPER, 'utf8');
    const ported = portSource(
      'gesture-handlers-create-native-wrapper',
      {
        'index.ts':
          "export { default as createNativeWrapper } from './handlers/createNativeWrapper';",
        'handlers/NativeViewGestureHandler.tsx': NATIVE_VIEW_GESTURE_HANDLER,
        'handlers/createNativeWrapper.tsx': source,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'createNativeWrapper')).toBe('ported');
  });

  it('compiles strictly with Angular AOT and preserves outer/inner refs, handlerTag, and cleanup', async () => {
    const source = readFileSync(REAL_CREATE_NATIVE_WRAPPER, 'utf8');
    const ported = portSource(
      'gesture-handlers-create-native-wrapper-live',
      {
        'index.ts':
          "export { default as createNativeWrapper } from './handlers/createNativeWrapper';",
        'handlers/NativeViewGestureHandler.tsx': NATIVE_VIEW_GESTURE_HANDLER,
        'handlers/createNativeWrapper.tsx': source,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'createNativeWrapper')).toBe('ported');

    const outDir = `${ported.outDir}-aot`;
    rmSync(outDir, { recursive: true, force: true });
    try {
      const nvghFile = join(
        ported.outDir,
        'handlers/NativeViewGestureHandler.ts',
      );
      writeFileSync(nvghFile, LIVE_OUTER_HANDLER, 'utf8');

      buildAngularPort(
        ported.outDir,
        [
          'index.ts',
          'handlers/createNativeWrapper.ts',
          'handlers/NativeViewGestureHandler.ts',
        ],
        outDir,
      );

      let innerMounted = 0;
      let innerDestroyed = 0;
      @Component({
        selector: 'InnerTarget',
        standalone: true,
        template: '<ng-content />',
      })
      class InnerTarget implements OnDestroy {
        @Input() enabled?: boolean;
        @Input() hitSlop?: number;
        @Input() testID?: string;
        @Input() label?: string;
        handlerTag?: number;
        constructor() {
          innerMounted += 1;
        }
        ngOnDestroy() {
          innerDestroyed += 1;
        }
      }

      const mod = (await import(
        pathToFileURL(join(outDir, 'handlers/createNativeWrapper.js')).href
      )) as {
        default: new () => {
          component: unknown;
          inputs: Record<string, unknown>;
          config: Record<string, unknown>;
          instance: unknown;
        };
      };
      const Wrapper = mod.default;
      let wrapperRef: { instance: unknown } | undefined;
      @Component({
        selector: 'GestureHost',
        standalone: true,
        imports: [Wrapper],
        template:
          '<CreateNativeWrapper #w [component]="inner" [inputs]="inputs" [config]="config" />',
      })
      class GestureHost {
        readonly inner = InnerTarget;
        inputs: Record<string, unknown> = {
          testID: 'inner-test',
          label: 'hello',
          hitSlop: 8,
        };
        config: Record<string, unknown> = { shouldActivateOnStart: true };
        @ViewChild('w') set wrapper(value: { instance: unknown } | undefined) {
          wrapperRef = value;
        }
      }

      for (const tag of [
        'InnerTarget',
        'GestureHost',
        'NativeViewGestureHandler',
        'CreateNativeWrapper',
      ]) {
        registerComposedComponent(tag);
      }
      const fabric = installRecordingFabric();
      createLiveTree(fabric);
      const rootTag = 90_981;
      const tick = (): Promise<void> =>
        new Promise(done => setTimeout(done, 0));

      mount(rootTag, GestureHost);
      try {
        await tick();
        await tick();

        expect(innerMounted).toBe(1);
        expect(wrapperRef?.instance).toBeInstanceOf(InnerTarget);
        expect((wrapperRef?.instance as InnerTarget).handlerTag).toBe(42);
        expect((wrapperRef?.instance as InnerTarget).testID).toBe('inner-test');
        expect((wrapperRef?.instance as InnerTarget).hitSlop).toBe(8);
      } finally {
        unmount(rootTag);
      }
      expect(innerDestroyed).toBe(1);
      expect(wrapperRef?.instance).toBeNull();
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });

  it('unwraps an outlet-descriptor outer handler in createNativeWrapper', () => {
    const source = readFileSync(REAL_CREATE_NATIVE_WRAPPER, 'utf8');
    const ported = portSource(
      'gesture-handlers-create-native-wrapper-outlet-outer',
      {
        'index.ts':
          "export { default as createNativeWrapper } from './handlers/createNativeWrapper';",
        'handlers/NativeViewGestureHandler.tsx': NATIVE_VIEW_GESTURE_HANDLER,
        'handlers/createNativeWrapper.tsx': source,
      },
      PORT_TARGET.angular,
    );
    expect(statusOf(ported, 'createNativeWrapper')).toBe('ported');
    const nvghFile = join(
      ported.outDir,
      'handlers/NativeViewGestureHandler.ts',
    );
    writeFileSync(
      nvghFile,
      `
        import { Component, Input } from '@angular/core';
        export interface NativeViewGestureHandlerProps {
          disallowInterruption?: boolean;
          shouldCancelWhenOutside?: boolean;
        }
        export const nativeViewProps = ['disallowInterruption', 'shouldCancelWhenOutside'] as const;
        class InnerHandler {}
        @Component({ selector: 'HandlerOutlet', standalone: true, template: '<ng-content />' })
        class _HandlerOutlet {
          @Input() Kept?: typeof InnerHandler;
          @Input() forwardedProps?: object;
        }
        export const NativeViewGestureHandler = {
          component: _HandlerOutlet,
          inputs: (forwardedProps: object) => ({ Kept: InnerHandler, forwardedProps }),
        };
      `,
      'utf8',
    );
    const outDir = `${ported.outDir}-aot`;
    rmSync(outDir, { recursive: true, force: true });
    try {
      buildAngularPort(
        ported.outDir,
        [
          'index.ts',
          'handlers/createNativeWrapper.ts',
          'handlers/NativeViewGestureHandler.ts',
        ],
        outDir,
      );
    } finally {
      rmSync(outDir, { recursive: true, force: true });
    }
  });
});
