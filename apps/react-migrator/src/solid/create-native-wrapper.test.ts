import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {
  createComponent,
  createRoot,
  createSignal,
  type Component,
} from 'solid-js';
import { vi } from 'vitest';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { portPackage } from '../port/port-package.ts';
import { PORT_TARGET } from '../port/targets.ts';

const WAVE2_GH_SRC = fileURLToPath(
  new URL(
    '../../node_modules/react-native-gesture-handler/src',
    import.meta.url,
  ),
);

const tempDirs: string[] = [];

function portInTemp(files: Record<string, string>) {
  const root = mkdtempSync(
    fileURLToPath(new URL('../../.solid-native-wrapper-', import.meta.url)),
  );
  tempDirs.push(root);
  const inDir = join(root, 'in');
  const outDir = join(root, 'out');
  for (const [rel, code] of Object.entries(files)) {
    mkdirSync(dirname(join(inDir, rel)), { recursive: true });
    writeFileSync(join(inDir, rel), code);
  }
  const report = portPackage(inDir, outDir, PORT_TARGET.solid);
  return {
    outDir,
    entries: report.entries,
    statusOf: (name: string) => {
      const entry = report.entries.find(each => each.name === name);
      return entry?.reason ?? entry?.status;
    },
  };
}

afterEach(() => {
  while (tempDirs.length > 0) {
    rmSync(tempDirs.pop()!, { recursive: true, force: true });
  }
});

const HANDLERS_FILES = {
  'NativeViewGestureHandler.tsx': `
    export const nativeViewProps = ['enabled', 'hitSlop', 'shouldActivateOnStart'] as const;
    export type NativeViewGestureHandlerProps = {
      enabled?: boolean;
      hitSlop?: number;
      shouldActivateOnStart?: boolean;
      testID?: string;
    };
    export function NativeViewGestureHandler(
      _props: NativeViewGestureHandlerProps & {
        ref?: (node: { handlerTag: number } | null) => void;
        children?: unknown;
      },
    ) {
      return null;
    }
  `,
  'createNativeWrapper.tsx': readFileSync(
    join(WAVE2_GH_SRC, 'handlers/createNativeWrapper.tsx'),
    'utf8',
  ),
  'index.ts':
    "export { default as createNativeWrapper } from './createNativeWrapper';\n",
};

const V3_FILES = {
  'detectors/index.ts': `
    export enum GestureDetectorType {
      Native = 0,
      Intercepting = 1,
      Virtual = 2,
    }
    export function InterceptingGestureDetector(_props: {
      gesture: unknown;
      children?: unknown;
    }) {
      return null;
    }
  `,
  'detectors/NativeDetector.tsx': `
    export function NativeDetector(_props: {
      gesture: unknown;
      children?: unknown;
    }) {
      return null;
    }
  `,
  'detectors/VirtualDetector/VirtualDetector.tsx': `
    export function VirtualDetector(_props: {
      gesture: unknown;
      children?: unknown;
    }) {
      return null;
    }
  `,
  'hooks/gestures/index.ts': `
    export function useNativeGesture(config: Record<string, unknown>) {
      return { handlerTag: 7, config };
    }
  `,
  'hooks/gestures/native/NativeTypes.ts': `
    export type NativeGestureConfig = Record<string, unknown>;
  `,
  'hooks/utils.ts': `
    export const NativeWrapperProps = new Set([
      'enabled',
      'hitSlop',
      'shouldActivateOnStart',
    ]);
  `,
  'types/index.ts': `
    export type InternalConfigProps<T> = {
      countNativeAsHandled?: boolean;
    } & Record<string, T>;
  `,
  'types/NativeWrapperType.ts': `
    import type { Ref } from 'react';
    export type WrapperSpecificProperties<T = unknown> = {
      ref?: Ref<T> | undefined;
      onGestureUpdate_CAN_CAUSE_INFINITE_RERENDER?: (gesture: unknown) => void;
    };
    export type NativeWrapperProperties<T = unknown> = {
      enabled?: boolean;
      hitSlop?: number;
      shouldActivateOnStart?: boolean;
      testID?: string;
    } & WrapperSpecificProperties<T>;
  `,
  'createNativeWrapper.tsx': readFileSync(
    join(WAVE2_GH_SRC, 'v3/createNativeWrapper.tsx'),
    'utf8',
  ),
  'index.ts':
    "export { default as createNativeWrapper } from './createNativeWrapper';\n",
};

describe('gesture-handler createNativeWrapper in Solid', () => {
  it.each(['handlers', 'v3'])(
    'projects the tagged child and tracks props in %s',
    async version => {
      const isLegacy = version === 'handlers';
      const ported = portInTemp(isLegacy ? HANDLERS_FILES : V3_FILES);
      expect(ported.statusOf('createNativeWrapper')).toBe('ported');
      type IProps = {
        ref?: (value: object | null) => void;
        children?: string;
        enabled?: boolean;
        testID?: string;
        shouldActivateOnStart?: boolean;
        gesture?: { config: IProps };
      };
      let outer: IProps = {};
      let child: IProps = {};
      const detector = (props: IProps) => {
        outer = props;
        props.ref?.({ handlerTag: 41 });
        return props.children;
      };
      const module = join(
        ported.outDir,
        isLegacy
          ? 'NativeViewGestureHandler.tsx'
          : 'detectors/NativeDetector.tsx',
      );
      vi.doMock(module, () => ({
        NativeDetector: detector,
        NativeViewGestureHandler: detector,
        nativeViewProps: ['enabled', 'shouldActivateOnStart'],
      }));
      const port: {
        default: (
          component: Component<IProps>,
          config: IProps,
        ) => Component<IProps>;
      } = await import(
        /* @vite-ignore */ join(ported.outDir, 'createNativeWrapper.tsx')
      );
      const instance = { name: 'child' };
      const wrapped = port.default(
        props => {
          child = props;
          props.ref?.(instance);
          return props.children;
        },
        { shouldActivateOnStart: true },
      );
      const [enabled, update] = createSignal(false);
      const ref = vi.fn();
      const dispose = createRoot(stop => {
        expect(
          createComponent(wrapped, {
            ref,
            get enabled() {
              return enabled();
            },
            get testID() {
              return enabled() ? 'on' : 'off';
            },
            children: 'projected',
          }),
        ).toBe('projected');
        return stop;
      });
      try {
        const config = () => (isLegacy ? outer : outer.gesture?.config);
        expect(config()?.shouldActivateOnStart).toBe(true);
        expect(config()?.enabled).toBe(false);
        expect(child.testID).toBe('off');
        expect(child.shouldActivateOnStart).toBeUndefined();
        expect(ref.mock.calls[0]?.[0]).toBe(instance);
        if (isLegacy) expect(instance).toHaveProperty('handlerTag', 41);
        update(true);
        expect(config()?.enabled).toBe(true);
        expect(child.enabled).toBe(true);
        expect(child.testID).toBe('on');
        expect(ref).toHaveBeenCalledTimes(1);
      } finally {
        dispose();
        vi.doUnmock(module);
      }
      expect(ref).toHaveBeenLastCalledWith(null);
    },
  );

  it('ports a ref-bearing factory with destructured props and ref prop', () => {
    const ported = portInTemp({
      'index.tsx': `
        import type { ComponentType, Ref } from 'react';
        export function createWrapper<P extends { testID?: string }>(
          Component: ComponentType<P>,
        ) {
          const ComponentWrapper = ({
            ref,
            testID,
            ...rest
          }: P & { ref?: Ref<unknown> }) => {
            return <Component {...(rest as P)} testID={testID} ref={ref} />;
          };
          ComponentWrapper.displayName = 'Wrapped';
          return ComponentWrapper;
        }
      `,
    });
    expect(ported.statusOf('createWrapper')).toBe('ported');
  });
});
