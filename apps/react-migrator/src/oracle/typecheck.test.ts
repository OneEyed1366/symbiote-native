// tsc over a generated copy, with the modules its package has and this one does not
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import '../slow-compile.fixture';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { addedErrors, typecheckPort } from './typecheck';

const SCRATCH = fileURLToPath(
  new URL('../../.ports/typecheck', import.meta.url),
);

function write(path: string, code: string): void {
  mkdirSync(join(path, '..'), { recursive: true });
  writeFileSync(path, code);
}

function copyOf(
  name: string,
  code: string,
): { outDir: string; installed: string } {
  const base = join(SCRATCH, name);
  rmSync(base, { recursive: true, force: true });
  write(join(base, 'copy/index.ts'), code);
  write(
    join(base, 'installed/index.d.ts'),
    'export type Subscription = { remove: () => void };',
  );
  return { outDir: join(base, 'copy'), installed: join(base, 'installed') };
}

const IMPORTER =
  "import type { Subscription } from 'beside-the-package';\nexport type IKept = Subscription;";

// Upstream's own types fail some checks of ours, which says nothing about the port
describe('the errors a copy adds to those of upstream', () => {
  it('keeps React baseline diagnostics when there are no Svelte files', () => {
    const { outDir } = copyOf('react-entry', 'export const value = missing;');
    const errors = typecheckPort(outDir, 'react', {}, { entry: 'index.ts' });
    expect(errors).toEqual(["index.ts: Cannot find name 'missing'."]);
  });

  const SHARED = "Asset.ts: Parameter 's' implicitly has an 'any' type.";
  const OWN = "Hooks.ts: Cannot find name 'gone'.";

  it('leave out what upstream has under the same check', () => {
    expect(addedErrors([SHARED, OWN], [SHARED])).toEqual([OWN]);
  });

  // A JSX target writes the file upstream has as `.ts` under `.tsx`
  it('leave out what upstream has in a file of the same name under another extension', () => {
    const upstream = ["Bar.ts: Type 'Immediate' is not assignable."];

    expect(
      addedErrors(["Bar.tsx: Type 'Immediate' is not assignable."], upstream),
    ).toEqual([]);
  });

  it('leave out what upstream has in a file a svelte port moved to a rune module', () => {
    const upstream = ["Bar.ts: Type 'Immediate' is not assignable."];

    expect(
      addedErrors(
        ["Bar.runes.svelte.ts: Type 'Immediate' is not assignable."],
        upstream,
      ),
    ).toEqual([]);
  });

  it('matches component extensions only when the full filename matches', () => {
    const upstream = ["components/Style.tsx: Type 'URL' is not assignable."];
    const svelte = "components/Style.svelte: Type 'URL' is not assignable.";
    const vue = "components/Style.vue: Type 'URL' is not assignable.";
    const different = "other/Style.svelte: Type 'URL' is not assignable.";
    const differentStem = "components/Other.vue: Type 'URL' is not assignable.";
    expect(
      addedErrors(
        [svelte, vue, different, differentStem],
        [...upstream, ...upstream],
      ),
    ).toEqual([different, differentStem]);
  });

  it('count each error, so a second one like it is the copy`s own', () => {
    expect(addedErrors([SHARED, SHARED], [SHARED])).toEqual([SHARED]);
  });
});

describe('typecheck of a copy', () => {
  it('finds a module of the package through the paths it is given', () => {
    const { outDir, installed } = copyOf('paths', IMPORTER);

    expect(
      typecheckPort(outDir, 'solid', { 'beside-the-package': [installed] }),
    ).toEqual([]);
  });

  // Upstream builds with unused names reported, so some of its directives answer only to that
  it('lets stand a directive upstream needs for a field it never reads', () => {
    const code = [
      'export class Resolver {',
      '  // @ts-expect-error: Never read locally',
      '  private readonly url: string;',
      '  constructor(url: string) {',
      '    this.url = url;',
      '  }',
      '}',
    ].join('\n');
    const { outDir } = copyOf('unread', code);

    expect(typecheckPort(outDir, 'solid')).toEqual([]);
  });

  it('checks the native microtask API without enabling browser globals', () => {
    const { outDir } = copyOf(
      'native-microtasks',
      `export function schedule(callback: () => void) {
        queueMicrotask(callback);
      }
      // @ts-expect-error The host requires a callback.
      queueMicrotask(1);
      // @ts-expect-error Native Solid has no browser document.
      document.createElement('div');`,
    );

    expect(typecheckPort(outDir, 'solid')).toEqual([]);
  });

  // The plain file beside a `.native` one is kept for its types, and a phone never runs it
  it('leaves the web twin of a native file out of what it reports', () => {
    const { outDir } = copyOf('twin', 'export const kept = 1;');
    write(join(outDir, 'Module.native.ts'), 'export const listen = 1;');
    write(
      join(outDir, 'Module.ts'),
      "export const listen = addEventListener('change', () => undefined);",
    );

    expect(typecheckPort(outDir, 'solid')).toEqual([]);
  });

  it('still reports a plain file that has no native one beside it', () => {
    const { outDir } = copyOf('alone', 'export const kept = 1;');
    write(
      join(outDir, 'Module.ts'),
      "export const listen = addEventListener('change', () => undefined);",
    );

    expect(typecheckPort(outDir, 'solid').join('\n')).toContain(
      "Cannot find name 'addEventListener'",
    );
  });

  // Metro loads `Picker.android` for `./Picker`, and the plain file only warns
  it('checks only reachable modules when given a platform entry', () => {
    const { outDir } = copyOf('platform-entry', "import './Dialog';");
    write(join(outDir, 'Dialog.android.ts'), "import './androidUtils';");
    write(
      join(outDir, 'androidUtils.ts'),
      "import { open } from './Native';\nopen(1);",
    );
    write(
      join(outDir, 'Native.android.ts'),
      'export const open = (_id: number) => true;',
    );
    write(join(outDir, 'Native.ios.ts'), 'export const open = () => true;');
    write(join(outDir, 'Dialog.ios.ts'), 'export const title: string = 1;');
    const entry = 'index.ts';
    expect(
      typecheckPort(outDir, 'react', {}, { platform: 'android', entry }),
    ).toEqual([]);
    expect(
      typecheckPort(outDir, 'react', {}, { platform: 'ios', entry }),
    ).toEqual([expect.stringContaining('Dialog.ios.ts: Type')]);
  });

  it('checks a shared caller against the selected platform signature', () => {
    const { outDir } = copyOf(
      'platform-choice',
      "import { open } from './Picker';\nopen(1);",
    );
    write(
      join(outDir, 'Picker.android.ts'),
      'export const open = (_id: number): void => undefined;',
    );
    write(
      join(outDir, 'Picker.ios.ts'),
      'export const open = (_id: string): void => undefined;',
    );
    expect(typecheckPort(outDir, 'react')).toEqual([]);
    expect(typecheckPort(outDir, 'react', {}, { platform: 'ios' })).toEqual([
      expect.stringContaining(
        "Argument of type 'number' is not assignable to parameter of type 'string'",
      ),
    ]);
  });

  it('reads the android file where a plain file of the same name stands beside it', () => {
    const { outDir } = copyOf(
      'android',
      "import { open } from './Picker';\nopen(1);",
    );
    write(
      join(outDir, 'Picker.ts'),
      'export const open = (): void => undefined;',
    );
    write(
      join(outDir, 'Picker.android.ts'),
      'export const open = (_id: number): void => undefined;',
    );

    expect(typecheckPort(outDir, 'solid')).toEqual([]);
  });

  it('reports the file and the message of an error', () => {
    const { outDir } = copyOf('broken', IMPORTER);

    expect(typecheckPort(outDir, 'solid').join('\n')).toContain(
      "index.ts: Cannot find module 'beside-the-package'",
    );
  });
});

// Upstream builds without the `override` rule our base config asks for
describe('typecheck of a copy, as upstream builds', () => {
  const OVERRIDING = [
    'class Base { run(): void {} }',
    'export class Sub extends Base { run(): void {} }',
  ].join('\n');

  it('lets a subclass method stand with no `override`', () => {
    const { outDir } = copyOf('override', OVERRIDING);

    expect(typecheckPort(outDir, 'react')).toEqual([]);
  });

  // An app has no node types: React Native's globals type a timer as the number the phone returns
  it.each(['react', 'solid'] as const)(
    'types the timers of a phone as numbers under %s',
    target => {
      const { outDir } = copyOf(
        `timers-${target}`,
        'export const soon: number = setImmediate(() => undefined);\nexport const later: number = setTimeout(() => undefined, 0);',
      );

      expect(typecheckPort(outDir, target)).toEqual([]);
    },
  );

  // `lib.dom.d.ts` accepts any callback in `setTimeout`, including Promise's `resolve`
  it.each(['react', 'solid'] as const)(
    'accepts a Promise resolve callback in setTimeout under %s',
    target => {
      const { outDir } = copyOf(
        `delay-${target}`,
        'export const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));',
      );

      expect(typecheckPort(outDir, target)).toEqual([]);
    },
  );

  // Metro inlines `process.env`, so an app reads it with no node types
  it('reads process.env as Metro inlines it', () => {
    const { outDir } = copyOf(
      'process',
      'export const mode = process.env.NODE_ENV;',
    );

    expect(typecheckPort(outDir, 'solid')).toEqual([]);
  });

  // A file beside the copy has its own tsc, and an app takes it built
  it('leaves out an error that sits in a file outside the copy', () => {
    const { outDir, installed } = copyOf('outside', IMPORTER);
    write(
      join(installed, 'outside.ts'),
      "export type Subscription = { remove: () => void };\nexport const bad: number = 'x';",
    );

    const errors = typecheckPort(outDir, 'solid', {
      'beside-the-package': [join(installed, 'outside.ts')],
    });

    expect(errors).toEqual([]);
  });
});
