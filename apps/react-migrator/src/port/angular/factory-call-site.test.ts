import '@angular/compiler';
import '../../slow-compile.fixture';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Component, Input, ViewChild } from '@angular/core';
import { afterEach, describe, expect, it } from 'vitest';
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

const REAL_LEGACY_WRAPPER = resolve(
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
    shouldCancelWhenOutside?: boolean;
  }
  export const nativeViewProps = [
    'enabled',
    'hitSlop',
    'testID',
    'shouldActivateOnStart',
    'disallowInterruption',
    'shouldCancelWhenOutside',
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
    shouldCancelWhenOutside?: boolean;
  }
  export const nativeViewProps = [
    'enabled',
    'hitSlop',
    'testID',
    'shouldActivateOnStart',
    'disallowInterruption',
    'shouldCancelWhenOutside',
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
    @Input() shouldCancelWhenOutside?: boolean;
    handlerTag = 42;
  }
`;

const ROOT_TAG = 1;
const tick = () => new Promise<void>(done => setTimeout(done, 0));

describe('Angular factory call sites (createNativeWrapper)', () => {
  afterEach(() => {
    unmount(ROOT_TAG);
  });

  it('lowers a top-level createNativeWrapper call into an Angular component class and compiles strict AOT', async () => {
    const source = readFileSync(REAL_LEGACY_WRAPPER, 'utf8');
    const port = portSource(
      'angular-factory-call-site-unique',
      {
        'index.ts': "export { WrappedBox } from './wrapped';\n",
        'handlers/NativeViewGestureHandler.tsx': NATIVE_VIEW_GESTURE_HANDLER,
        'handlers/createNativeWrapper.tsx': source,
        'wrapped.tsx': [
          "import React from 'react';",
          "import { View } from 'react-native';",
          "import createNativeWrapper from './handlers/createNativeWrapper';",
          'export const PlainBox = ({ testID, children }: { testID?: string; children?: React.ReactNode }) => (',
          '  <View testID={testID}>{children}</View>',
          ');',
          'export const WrappedBox = createNativeWrapper(PlainBox, {',
          '  disallowInterruption: true,',
          '  shouldCancelWhenOutside: false,',
          '});',
        ].join('\n'),
      },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'createNativeWrapper')).toBe('ported');
    const wrapped = readFileSync(join(port.outDir, 'wrapped.ts'), 'utf8');
    expect(wrapped).not.toMatch(/=\s*createNativeWrapper\s*\(/);
    expect(wrapped).toContain('class WrappedBox');
    expect(wrapped).toContain('[component]="component"');
    expect(wrapped).toContain('[config]="config"');

    const aotDir = `${port.outDir}-aot`;
    try {
      writeFileSync(
        join(port.outDir, 'handlers/NativeViewGestureHandler.ts'),
        LIVE_OUTER_HANDLER,
      );
      buildAngularPort(
        port.outDir,
        [
          'index.ts',
          'wrapped.ts',
          'handlers/createNativeWrapper.ts',
          'handlers/NativeViewGestureHandler.ts',
        ],
        aotDir,
      );
      const { WrappedBox } = (await import(
        /* @vite-ignore */ pathToFileURL(join(aotDir, 'wrapped.js')).href
      )) as { WrappedBox: new () => Record<string, unknown> };

      const fabric = installRecordingFabric();
      const live = createLiveTree(fabric);
      fabric.reset();

      @Component({
        selector: 'FactoryCallHost',
        standalone: true,
        imports: [WrappedBox],
        template:
          '<WrappedBox [forwardedProps]="props"><view testID="projected-in-wrapper"></view></WrappedBox>',
      })
      class FactoryCallHost {
        props = { testID: 'wrapped-box' };
      }

      registerComposedComponent('WrappedBox');
      mount(ROOT_TAG, FactoryCallHost);
      await tick();
      await tick();
      const hits = live.findAllLive(
        live.appRoot(),
        node => node.props.testID === 'wrapped-box',
      );
      expect(hits).toHaveLength(1);
    } finally {
      rmSync(aotDir, { recursive: true, force: true });
    }
  });

  it('lowers an unexported createNativeWrapper call without duplicate binding errors', () => {
    const source = readFileSync(REAL_LEGACY_WRAPPER, 'utf8');
    const port = portSource(
      'angular-factory-call-unexported-inner',
      {
        'index.ts': "export { LegacyRawButton } from './buttons';\n",
        'handlers/NativeViewGestureHandler.tsx': NATIVE_VIEW_GESTURE_HANDLER,
        'handlers/createNativeWrapper.tsx': source,
        'buttons.tsx': [
          "import React from 'react';",
          "import { View } from 'react-native';",
          "import createNativeWrapper from './handlers/createNativeWrapper';",
          'type InnerProps = { testID?: string; needsOffscreenAlphaCompositing?: boolean; children?: React.ReactNode };',
          'const ButtonBase = ({ testID, children }: InnerProps) => <View testID={testID}>{children}</View>;',
          'const LegacyRawButtonInner = createNativeWrapper<InnerProps>(ButtonBase, {',
          '  shouldCancelWhenOutside: false,',
          '});',
          "export const LegacyRawButton = (props: Omit<InnerProps, 'needsOffscreenAlphaCompositing'>) => (",
          '  <LegacyRawButtonInner {...props} needsOffscreenAlphaCompositing />',
          ');',
        ].join('\n'),
      },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'createNativeWrapper')).toBe('ported');
    const buttons = readFileSync(join(port.outDir, 'buttons.ts'), 'utf8');
    expect(buttons).not.toMatch(/=\s*createNativeWrapper\s*\(/);
    expect(buttons).toContain('class LegacyRawButtonInner');
    expect(buttons).toContain('class LegacyRawButton');
  });

  it('keeps value/type pairs collision-free under strict tsc', () => {
    const source = readFileSync(REAL_LEGACY_WRAPPER, 'utf8');
    const port = portSource(
      'angular-factory-call-value-type-pair',
      {
        'index.ts': "export { LegacyRefreshControl } from './wrapped';\n",
        'handlers/NativeViewGestureHandler.tsx': NATIVE_VIEW_GESTURE_HANDLER,
        'handlers/createNativeWrapper.tsx': source,
        'wrapped.tsx': [
          "import React from 'react';",
          "import { View } from 'react-native';",
          "import createNativeWrapper from './handlers/createNativeWrapper';",
          'export const PlainControl = ({ testID }: { testID?: string }) => <View testID={testID} />;',
          'export const LegacyRefreshControl = createNativeWrapper(PlainControl, {',
          '  disallowInterruption: true,',
          '});',
          'export type LegacyRefreshControl = typeof LegacyRefreshControl & { refresh?: () => void };',
        ].join('\n'),
      },
      PORT_TARGET.angular,
    );

    const wrapped = readFileSync(join(port.outDir, 'wrapped.ts'), 'utf8');
    expect(wrapped).toContain(
      'export const LegacyRefreshControl = _LegacyRefreshControl;',
    );
    expect(wrapped).toContain(
      'export type LegacyRefreshControl = typeof LegacyRefreshControl',
    );

    const aotDir = `${port.outDir}-aot`;
    try {
      writeFileSync(
        join(port.outDir, 'handlers/NativeViewGestureHandler.ts'),
        LIVE_OUTER_HANDLER,
      );
      buildAngularPort(
        port.outDir,
        [
          'index.ts',
          'wrapped.ts',
          'handlers/createNativeWrapper.ts',
          'handlers/NativeViewGestureHandler.ts',
        ],
        aotDir,
      );
    } finally {
      rmSync(aotDir, { recursive: true, force: true });
    }
  });

  it('ports same-file createNativeWrapper used by ScrollView below a provider and preserves attrs, children, ref and cleanup', async () => {
    const source = readFileSync(REAL_LEGACY_WRAPPER, 'utf8');
    const port = portSource(
      'angular-factory-call-same-file-scrollview',
      {
        'index.ts': "export { ScrollView } from './scroll';\n",
        'handlers/NativeViewGestureHandler.tsx': NATIVE_VIEW_GESTURE_HANDLER,
        'handlers/createNativeWrapper.tsx': source,
        'Provider.tsx': [
          "import type { ReactNode } from 'react';",
          'export const ScrollViewResponderProvider = ({ children }: { children?: ReactNode }) => <>{children}</>;',
        ].join('\n'),
        'scroll.tsx': [
          "import React from 'react';",
          "import { View } from 'react-native';",
          "import createNativeWrapper from './handlers/createNativeWrapper';",
          "import { ScrollViewResponderProvider } from './Provider';",
          'export const PlainScroll = ({ testID, children }: { testID?: string; children?: React.ReactNode }) => (',
          '  <View testID={testID}>{children}</View>',
          ');',
          'const GHScrollView = createNativeWrapper(PlainScroll, {',
          '  disallowInterruption: true,',
          '});',
          'export const ScrollView = (props: { testID?: string; children?: React.ReactNode; ref?: React.Ref<unknown> }) => {',
          '  const { children, ...rest } = props;',
          '  return (',
          '    <ScrollViewResponderProvider>',
          '      <GHScrollView {...rest} ref={props.ref}>{children}</GHScrollView>',
          '    </ScrollViewResponderProvider>',
          '  );',
          '};',
        ].join('\n'),
      },
      PORT_TARGET.angular,
    );

    expect(statusOf(port, 'ScrollView')).toBe('ported');
    const scroll = readFileSync(join(port.outDir, 'scroll.ts'), 'utf8');
    expect(scroll).not.toMatch(/=\s*createNativeWrapper\s*\(/);
    expect(scroll).toContain('class GHScrollView');
    expect(scroll).toContain('class ScrollView');

    const aotDir = `${port.outDir}-aot`;
    try {
      writeFileSync(
        join(port.outDir, 'handlers/NativeViewGestureHandler.ts'),
        LIVE_OUTER_HANDLER,
      );
      buildAngularPort(
        port.outDir,
        [
          'index.ts',
          'scroll.ts',
          'Provider.ts',
          'handlers/createNativeWrapper.ts',
          'handlers/NativeViewGestureHandler.ts',
        ],
        aotDir,
      );
      const { ScrollView } = (await import(
        /* @vite-ignore */ pathToFileURL(join(aotDir, 'scroll.js')).href
      )) as { ScrollView: new () => Record<string, unknown> };

      const fabric = installRecordingFabric();
      fabric.reset();

      const { GHScrollView } = (await import(
        /* @vite-ignore */ pathToFileURL(join(aotDir, 'scroll.js')).href
      )) as {
        GHScrollView: new () => { instance?: { handlerTag?: number } | null };
      };

      let ghRef: { instance?: { handlerTag?: number } | null } | undefined;
      @Component({
        selector: 'ScrollViewHost',
        standalone: true,
        imports: [ScrollView, GHScrollView],
        template: [
          '<ScrollView [forwardedProps]="props"><view testID="scroll-child"></view></ScrollView>',
          '<GHScrollView #gh [forwardedProps]="ghProps"></GHScrollView>',
        ].join(''),
      })
      class ScrollViewHost {
        props = { testID: 'scroll-target' };
        ghProps = { testID: 'gh-target' };
        @ViewChild('gh') set gh(
          ref: { instance?: { handlerTag?: number } | null } | undefined,
        ) {
          ghRef = ref;
        }
      }

      registerComposedComponent('ScrollView');
      registerComposedComponent('GHScrollView');
      mount(ROOT_TAG, ScrollViewHost);
      await tick();
      await tick();
      const live = createLiveTree(fabric);
      expect(
        live.findAllLive(
          live.appRoot(),
          node => node.props.testID === 'scroll-target',
        ),
      ).toHaveLength(1);
      expect(
        live.findAllLive(
          live.appRoot(),
          node => node.props.testID === 'scroll-child',
        ),
      ).toHaveLength(1);
      expect(ghRef?.instance).toBeTruthy();
      expect(ghRef?.instance?.handlerTag).toBe(42);

      unmount(ROOT_TAG);
      await tick();
      expect(ghRef?.instance ?? null).toBeNull();
    } finally {
      rmSync(aotDir, { recursive: true, force: true });
    }
  });
});
