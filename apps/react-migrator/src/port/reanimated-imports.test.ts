import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../slow-compile.fixture';
import { portSource } from './rules-harness';
import { PORT_TARGET } from './targets';
import type { IPortTarget } from './targets';

const HOOK_MODULE = [
  "import { Easing, useAnimatedRef, useEvent, useSharedValue, useSharedValue as useSV, withTiming, type SharedValue } from 'react-native-reanimated';",
  "import type { AnimatedRef } from 'react-native-reanimated';",
  "export { useAnimatedProps, useDerivedValue as useReexportedDerived } from './reanimated';",
  'export function useDemo(value: SharedValue<number>) {',
  '  const ref: AnimatedRef<object> = useAnimatedRef<object>();',
  '  const a = useSharedValue(0);',
  '  const b = useSV(1);',
  '  const easing = Easing.bezier(0, 0, 1, 1);',
  '  const anim = withTiming(value.value, { easing });',
  "  useEvent(() => {}, ['onMove'], false);",
  '  return { ref, a, b, anim };',
  '}',
].join('\n');

const WRAPPER_MODULE = [
  'import {',
  '  useDerivedValue as useReanimatedDerivedValue,',
  '  useAnimatedStyle as useReanimatedAnimatedStyle,',
  "} from 'react-native-reanimated';",
  'export const useDerivedValue: typeof useReanimatedDerivedValue = (updater) =>',
  '  useReanimatedDerivedValue(updater);',
  'export const useAnimatedStyle: typeof useReanimatedAnimatedStyle = (updater) =>',
  '  useReanimatedAnimatedStyle(updater);',
].join('\n');

const REEXPORT_MODULE = [
  "export { useAnimatedProps, useDerivedValue } from 'react-native-reanimated';",
  "export type { SharedValue } from 'react-native-reanimated';",
].join('\n');

const ADAPTER_TARGETS: ReadonlyArray<[IPortTarget, string]> = [
  [PORT_TARGET.vueSfc, '@symbiote-native/reanimated/vue'],
  [PORT_TARGET.vueTsx, '@symbiote-native/reanimated/vue'],
  [PORT_TARGET.solid, '@symbiote-native/reanimated/solid'],
  [PORT_TARGET.svelte, '@symbiote-native/reanimated/svelte'],
  [PORT_TARGET.angular, '@symbiote-native/reanimated/angular'],
];

const fromModule = (specifier: string): RegExp =>
  new RegExp(`from ['"]${specifier.replace('/', '\\/')}['"]`);

describe('shared module reanimated runtime imports', () => {
  it.each(ADAPTER_TARGETS)(
    'retargets value imports including useEvent and useAnimatedRef for %s while keeping types, aliases, and generics',
    (target, adapterPackage) => {
      const adapterEventModule = [
        `import { useEvent } from '${adapterPackage}';`,
        "export const useAdapterMove = () => useEvent(() => {}, ['onMove']);",
      ].join('\n');

      const ported = portSource(
        `reanimated-imports/${target}`,
        {
          'index.ts': `${HOOK_MODULE}\nexport { useAdapterMove } from './adapter-event';\n`,
          'reanimated.native.ts': WRAPPER_MODULE,
          'reanimated.ts': REEXPORT_MODULE,
          'adapter-event.ts': adapterEventModule,
        },
        target,
      );

      const hookCode = readFileSync(join(ported.outDir, 'index.ts'), 'utf8');
      expect(hookCode).toMatch(fromModule(adapterPackage));
      expect(hookCode).toMatch(/useSharedValue as useSV/);
      expect(hookCode).toMatch(
        new RegExp(
          `import \\{[^}]*useEvent[^}]*\\} from ['"]${adapterPackage.replace('/', '\\/')}['"]`,
        ),
      );
      expect(hookCode).toMatch(
        new RegExp(
          `import \\{[^}]*useAnimatedRef[^}]*\\} from ['"]${adapterPackage.replace('/', '\\/')}['"]`,
        ),
      );
      expect(hookCode).not.toMatch(
        /import type \{[^}]*AnimatedRef[^}]*\} from ['"]react-native-reanimated['"]/,
      );
      expect(hookCode).toMatch(
        new RegExp(
          `import type \\{[^}]*useAnimatedRef as \\w+[^}]*\\} from ['"]${adapterPackage.replace('/', '\\/')}['"]`,
        ),
      );
      expect(hookCode).toMatch(
        /type AnimatedRef<[^>]+> = ReturnType<typeof \w+>;/,
      );
      expect(hookCode).toMatch(
        /import type \{[^}]*SharedValue[^}]*\} from ['"]react-native-reanimated['"]/,
      );
      expect(hookCode).not.toMatch(
        /import \{[^}]*useEvent[^}]*\} from ['"]react-native-reanimated['"]/,
      );
      expect(hookCode).not.toMatch(
        /import \{[^}]*useAnimatedRef[^}]*\} from ['"]react-native-reanimated['"]/,
      );
      expect(hookCode).not.toMatch(
        /import \{[^}]*useSharedValue[^}]*\} from ['"]react-native-reanimated['"]/,
      );
      expect(hookCode).not.toMatch(
        /import \{[^}]*Easing[^}]*\} from ['"]react-native-reanimated['"]/,
      );
      expect(hookCode).not.toMatch(
        /import \{[^}]*withTiming[^}]*\} from ['"]react-native-reanimated['"]/,
      );

      const adapterEventCode = readFileSync(
        join(ported.outDir, 'adapter-event.ts'),
        'utf8',
      );
      expect(adapterEventCode).toMatch(
        new RegExp(
          `import \\{[^}]*useEvent[^}]*\\} from ['"]${adapterPackage.replace('/', '\\/')}['"]`,
        ),
      );

      const wrapperCode = readFileSync(
        join(ported.outDir, 'reanimated.native.ts'),
        'utf8',
      );
      expect(wrapperCode).toMatch(fromModule(adapterPackage));
      expect(wrapperCode).not.toMatch(/from ['"]react-native-reanimated['"]/);
      expect(wrapperCode).toMatch(
        /useDerivedValue as useReanimatedDerivedValue/,
      );
      expect(wrapperCode).toMatch(/(?:use|inject)DerivedValue<[^>]+>/);

      const reexportCode = readFileSync(
        join(ported.outDir, 'reanimated.ts'),
        'utf8',
      );
      expect(reexportCode).toMatch(
        new RegExp(
          `export \\{[^}]*useAnimatedProps[^}]*useDerivedValue[^}]*\\} from ['"]${adapterPackage.replace('/', '\\/')}['"]`,
        ),
      );
      expect(reexportCode).toMatch(
        /export type \{[^}]*SharedValue[^}]*\} from ['"]react-native-reanimated['"]/,
      );
    },
  );

  it('routes React runtime calls and animated refs through the React adapter', () => {
    const ported = portSource(
      'reanimated-imports/react',
      {
        'index.ts': HOOK_MODULE,
        'reanimated.ts': REEXPORT_MODULE,
      },
      PORT_TARGET.react,
    );

    const hookCode = readFileSync(join(ported.outDir, 'index.ts'), 'utf8');
    expect(hookCode).toMatch(fromModule('@symbiote-native/reanimated/react'));
    expect(hookCode).toMatch(
      /import type \{ SharedValue \} from ['"]react-native-reanimated['"]/,
    );
    expect(hookCode).toMatch(
      /type AnimatedRef<_Target = unknown> = ReturnType<typeof/,
    );

    const reexportCode = readFileSync(
      join(ported.outDir, 'reanimated.ts'),
      'utf8',
    );
    expect(reexportCode).toMatch(
      fromModule('@symbiote-native/reanimated/react'),
    );
    expect(reexportCode).toMatch(
      /export type \{ SharedValue \} from ['"]react-native-reanimated['"]/,
    );
  });
});
