// `expo-modules-core` writes some of its API as React hooks, which no other framework can call
import { existsSync, readFileSync } from 'node:fs';
import '../slow-compile.fixture';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { typecheckPort } from '../oracle/typecheck';
import { PORT_STATUS } from './ledger';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';
import type { IPortTarget } from './targets';

const LIBRARY = 'node_modules/expo-modules-core';

const CORE = {
  [`${LIBRARY}/package.json`]: '{ "name": "expo-modules-core" }',
  [`${LIBRARY}/src/index.ts`]: [
    "export * from './PermissionsInterface';",
    "export * from './PermissionsHook';",
  ].join('\n'),
  [`${LIBRARY}/src/PermissionsInterface.ts`]: [
    "export enum PermissionStatus { GRANTED = 'granted' }",
    'export type PermissionResponse = { status: PermissionStatus };',
  ].join('\n'),
  [`${LIBRARY}/src/PermissionsHook.ts`]: [
    "import { useEffect, useState } from 'react';",
    "import type { PermissionResponse } from './PermissionsInterface';",
    'export function createPermissionHook(read: () => Promise<PermissionResponse>) {',
    '  return () => usePermission(read);',
    '}',
    'function usePermission(read: () => Promise<PermissionResponse>) {',
    '  const [status, setStatus] = useState<PermissionResponse | null>(null);',
    '  useEffect(() => {',
    '    read().then(setStatus);',
    '  }, [read]);',
    '  return status;',
    '}',
  ].join('\n'),
};

const ASKS = {
  ...CORE,
  'index.ts': [
    "import { createPermissionHook, PermissionStatus } from 'expo';",
    "import type { PermissionResponse } from 'expo';",
    'const read = async (): Promise<PermissionResponse> => ({',
    '  status: PermissionStatus.GRANTED,',
    '});',
    'export const usePermissions = createPermissionHook(read);',
  ].join('\n'),
};

const HOOK_FILE = /expo-modules-core\/PermissionsHook(\.runes\.svelte)?\.ts$/;
const EVENT_FILE =
  /expo-modules-core\/hooks\/useEvent(\.runes\.svelte)?\.tsx?$/;

function ported(
  name: string,
  files: Record<string, string>,
  target: IPortTarget,
) {
  const port = portSource(`library-${name}-${target}`, files, target);
  const written: unknown = JSON.parse(
    readFileSync(join(port.outDir, 'ledger.json'), 'utf8'),
  );
  const library = join(port.outDir, '../in', LIBRARY, 'src');
  const read = (path: string): string =>
    readFileSync(join(port.outDir, path), 'utf8');
  return { ...port, written, library, read };
}

const filesOf = (ledger: unknown): string[] => {
  const files: unknown =
    typeof ledger === 'object' && ledger !== null
      ? Reflect.get(ledger, 'files')
      : [];
  return Array.isArray(files) ? files.map(String) : [];
};

describe('a React hook the package takes from `expo-modules-core`', () => {
  it.each(Object.values(PORT_TARGET))(
    'is ported from its source into the %s port, which type-checks',
    target => {
      const port = ported('asks', ASKS, target);

      const hook = filesOf(port.written).find(file => HOOK_FILE.test(file));
      expect(hook).toBeDefined();
      expect(
        typecheckPort(port.outDir, target, {
          'expo-modules-core': [port.library],
        }),
      ).toEqual([]);
    },
  );

  it('leaves no import of `expo`, which an app of ours does not depend on', () => {
    const { read } = ported('imports', ASKS, PORT_TARGET.vueSfc);
    const entry = read('index.ts');

    expect(entry).not.toMatch(/from ["']expo["']/);
    expect(entry).toMatch(/PermissionStatus.* from ["']expo-modules-core["']/);
    expect(entry).toMatch(
      /from ["']\.\/expo-modules-core\/PermissionsHook["']/,
    );
  });

  // A second copy of the enum would not type-check against the library's own
  it('reads the rest of the library from the library, not from a second copy', () => {
    const { written, read } = ported('rest', ASKS, PORT_TARGET.vueSfc);

    expect(filesOf(written).join()).not.toContain('PermissionsInterface');
    expect(read('expo-modules-core/PermissionsHook.ts')).toMatch(
      /from ["']expo-modules-core["']/,
    );
  });

  it('is not copied for a package that takes no hook', () => {
    const files = {
      ...CORE,
      'index.ts': "export { PermissionStatus } from 'expo';",
    };

    const { outDir, read } = ported('plain', files, PORT_TARGET.vueSfc);

    expect(read('index.ts')).toMatch(/from ["']expo-modules-core["']/);
    expect(existsSync(join(outDir, 'expo-modules-core'))).toBe(false);
  });

  it('keeps on `expo` a name the library does not export', () => {
    const files = {
      ...CORE,
      'index.ts': "export { registerRootComponent } from 'expo';",
    };

    const { read } = ported('own', files, PORT_TARGET.vueSfc);

    expect(read('index.ts')).toMatch(/from ["']expo["']/);
  });

  // `useReleasingSharedObject` names no React API itself: it hands its work to a hook that does
  describe('a library hook that only calls another hook of the library', () => {
    const files = {
      ...CORE,
      [`${LIBRARY}/src/index.ts`]: [
        "export * from './hooks/useWrapped';",
        "export * from './hooks/useInner';",
      ].join('\n'),
      // The library's own declarations are a type there, and a value of the same name at its root
      [`${LIBRARY}/src/ts-declarations/Shared.ts`]:
        'export declare class Shared { release(): void }',
      [`${LIBRARY}/src/hooks/useInner.ts`]: [
        "import { useRef } from 'react';",
        "import type { Shared } from '../ts-declarations/Shared';",
        'export function useInner<T extends Shared>(make: () => T): T {',
        '  const held = useRef<T | null>(null);',
        '  if (held.current === null) held.current = make();',
        '  return held.current;',
        '}',
      ].join('\n'),
      [`${LIBRARY}/src/hooks/useWrapped.ts`]: [
        "import type { DependencyList } from 'react';",
        "import { useInner } from './useInner';",
        'export function useWrapped<T>(make: () => T, _dependencies: DependencyList): T {',
        '  return useInner(make);',
        '}',
      ].join('\n'),
      'index.ts': [
        "import { useWrapped } from 'expo-modules-core';",
        'export function useMade() {',
        '  const made = useWrapped(() => ({ id: 1, release() {} }), []);',
        '  return made.id;',
        '}',
      ].join('\n'),
    };

    it.each(Object.values(PORT_TARGET))(
      'is ported with the hook it calls into the %s port, and nothing is refused',
      target => {
        const { read, entries, written, entryOut } = ported(
          'wrapped',
          files,
          target,
        );
        const names = filesOf(written).join();

        expect(names).toMatch(/hooks\/useWrapped/);
        expect(names).toMatch(/hooks\/useInner/);
        const inner = filesOf(written).find(file =>
          /hooks\/useInner/.test(file),
        );
        expect(read(inner ?? '')).toMatch(
          /from ["']expo-modules-core\/types["']/,
        );
        expect(read(entryOut)).toMatch(
          /from ["']\.\/expo-modules-core\/hooks\/useWrapped/,
        );
        expect(
          entries.filter(each => each.status === PORT_STATUS.refused),
        ).toEqual([]);
      },
    );
  });

  // `useEvent` is the one hook of `expo` that its own packages take, and `expo` is not installed
  describe('`useEvent`, which only `expo` has', () => {
    const hookWith = (setup: string[]): Record<string, string> => ({
      ...CORE,
      'index.ts': [
        "import { useMemo } from 'react';",
        "import { useEvent } from 'expo';",
        'type IEmitter = {',
        '  addListener(name: string, listener: (value: string) => void): { remove(): void };',
        '};',
        'export function useStatus(emitter: IEmitter) {',
        ...setup,
        '}',
      ].join('\n'),
    });
    const SHAPES = [
      ['returned straight', ["  return useEvent(emitter, 'status');"]],
      [
        'returned after a hook that holds a value',
        [
          "  const first = useMemo(() => 'idle', [emitter]);",
          "  return useEvent(emitter, 'status', first);",
        ],
      ],
    ] as const;

    describe.each(SHAPES)('%s', (shape, setup) => {
      it.each(Object.values(PORT_TARGET))(
        'is written into the %s port as a hook, and `useStatus` is not refused',
        target => {
          const files = hookWith([...setup]);
          const name = `event-${shape.replaceAll(' ', '-')}`;
          const port = ported(name, files, target);
          const { read, entries, written, entryOut } = port;
          const entry = read(entryOut);
          const hook = filesOf(written).find(file => EVENT_FILE.test(file));

          expect(
            typecheckPort(port.outDir, target, {
              'expo-modules-core': [port.library],
            }),
          ).toEqual([]);
          expect(entry).not.toMatch(/from ["']expo["']/);
          expect(entry).toMatch(
            /from ["']\.\/expo-modules-core\/hooks\/useEvent/,
          );
          expect(hook).toBeDefined();
          expect(read(hook ?? '')).toContain('addListener');
          // The name the entry asks for is the one the hook file exports, `injectEvent` on Angular
          const asked =
            /import \{ (\w+) \} from ["']\.\/expo-modules-core\/hooks\/useEvent/.exec(
              entry,
            );
          expect(read(hook ?? '')).toContain(`function ${asked?.[1]}`);
          expect(
            entries.filter(each => each.status === PORT_STATUS.refused),
          ).toEqual([]);
        },
      );
    });
  });

  // `expo` tells it from `ExpoGo`, a native module an app of ours can ask for too
  describe('`isRunningInExpoGo`, which only `expo` has', () => {
    const files = {
      ...CORE,
      'index.ts': [
        "import { isRunningInExpoGo } from 'expo';",
        'export const inExpoGo = (): boolean => isRunningInExpoGo();',
      ].join('\n'),
    };

    it.each(Object.values(PORT_TARGET))(
      'is written into the %s port, and the import of `expo` is gone',
      target => {
        const { read } = ported('expo-go', files, target);
        const entry = read('index.ts');

        expect(entry).not.toMatch(/from ["']expo["']/);
        expect(entry).toMatch(/from ["']\.\/expo-modules-core\/ExpoGo["']/);
        expect(read('expo-modules-core/ExpoGo.ts')).toContain(
          "requireNativeModule('ExpoGo')",
        );
      },
    );
  });
});
