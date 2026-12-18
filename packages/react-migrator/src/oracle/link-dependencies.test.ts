// A port resolves what its package depends on, as the package of an app that installed it would
import {
  existsSync,
  mkdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { linkDependencies } from '../source-graph';

const ROOT = fileURLToPath(new URL('../../.ports/links', import.meta.url));
const PACKAGE = join(ROOT, 'package');
const PORTS = join(ROOT, 'ports');

const MANIFEST = {
  dependencies: {
    plain: 'catalog:',
    '@scope/deep': 'catalog:',
    absent: 'catalog:',
    wrapped: 'catalog:',
  },
  devDependencies: {
    tooling: 'catalog:',
    '@types/typed': 'catalog:',
    '@types/ours': 'catalog:',
    peered: 'catalog:',
    'used-dev': 'catalog:',
  },
};

// What upstream itself builds with, and the packages it leaves to its consumer
const UPSTREAM_MANIFEST = {
  devDependencies: { '@types/typed': '*', '@types/missing': '*', tooling: '*' },
  peerDependencies: { peered: '*', unwanted: '*' },
};

const INSTALLED = [
  'plain',
  '@scope/deep',
  'tooling',
  'wrapped',
  '@types/typed',
  '@types/ours',
  'peered',
  'unwanted',
  'used-dev',
];

function put(file: string, content: string): void {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
}

const linked = (name: string): boolean =>
  existsSync(join(PORTS, 'node_modules', name, 'index.js'));

describe('the dependencies of a package, beside its ports', () => {
  beforeAll(() => {
    rmSync(ROOT, { recursive: true, force: true });
    put(join(PACKAGE, 'package.json'), JSON.stringify(MANIFEST));
    for (const name of INSTALLED)
      put(join(PACKAGE, 'node_modules', name, 'index.js'), '');
    put(
      join(PACKAGE, 'node_modules/wrapped/package.json'),
      JSON.stringify(UPSTREAM_MANIFEST),
    );
    put(
      join(PACKAGE, 'node_modules/wrapped/build/Used.js'),
      "import { run } from 'used-dev';\nexport const go = run;\n",
    );
    linkDependencies(PACKAGE, PORTS, 'wrapped');
  });

  // `expo-auth-session` imports `expo-modules-core`, which it leaves to `expo` and lists nowhere
  it('resolve a devDependency of the package that upstream imports', () => {
    expect(linked('used-dev')).toBe(true);
  });

  // Upstream's own `.d.ts` type-check only beside the types it builds with
  it.each(['plain', '@scope/deep', '@types/typed'])('resolve %s', name => {
    expect(linked(name)).toBe(true);
  });

  // The app that installs a package also installs the peers upstream asks of it
  it('resolve a peer of upstream the package installs for itself', () => {
    expect(linked('peered')).toBe(true);
  });

  it.each(['unwanted', 'tooling', 'absent', '@types/ours', '@types/missing'])(
    'give nothing for %s',
    name => {
      expect(linked(name)).toBe(false);
    },
  );

  // A port that still imported upstream would run upstream, and pass for the copy
  it('never give the upstream package being ported', () => {
    expect(linked('wrapped')).toBe(false);
  });

  it('stay linked when the package is ported again', () => {
    linkDependencies(PACKAGE, PORTS, 'wrapped');

    expect(linked('plain')).toBe(true);
  });

  // `expo-notifications` imports `abort-controller`, which the package itself never installs
  it('resolve a dependency of upstream from the folder upstream is installed in', () => {
    const store = join(ROOT, 'store/wrapped-1/node_modules');
    put(
      join(store, 'wrapped/package.json'),
      JSON.stringify({ dependencies: { own: '*', gone: '*' } }),
    );
    put(join(store, 'own/index.js'), '');
    const installed = join(ROOT, 'other/node_modules');
    mkdirSync(installed, { recursive: true });
    symlinkSync(join(store, 'wrapped'), join(installed, 'wrapped'), 'dir');
    put(join(ROOT, 'other/package.json'), '{}');

    linkDependencies(join(ROOT, 'other'), join(ROOT, 'other-ports'), 'wrapped');

    expect(
      existsSync(join(ROOT, 'other-ports/node_modules/own/index.js')),
    ).toBe(true);
    expect(existsSync(join(ROOT, 'other-ports/node_modules/gone'))).toBe(false);
  });

  // `expo-font` imports `expo-asset`, which it leaves to `expo`, so no peer of it names that
  it('resolve a package upstream imports that the spec names, if installed', () => {
    linkDependencies(PACKAGE, PORTS, 'wrapped', ['tooling', 'missing']);

    expect(linked('tooling')).toBe(true);
    expect(linked('missing')).toBe(false);
  });
});
