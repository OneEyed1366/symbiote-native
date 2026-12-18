// Which file of upstream loads the native module the oracle puts its fake under
import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { PLATFORM_SUFFIX, filesUnder } from '../source-graph.ts';
import { listenerEventsOf } from './native-seam.ts';
import type { IListenerEvents } from './native-seam.ts';

const UPSTREAM_SOURCE = /(?<!\.web|\.d)\.tsx?$/;
// An expo module is asked for by `requireNativeModule`, a TurboModule by `getEnforcing`
// (React Native's registry) or `getEnforcingNativeModule` (the engine's, which our ports use)
const LOADER = '(?:requireNativeModule|getEnforcing(?:NativeModule)?)';
const LOAD_CALL = new RegExp(`\\b${LOADER}\\b`);
const ASKED_NAME = new RegExp(`${LOADER}(?:<[^(]*>)?\\(\\s*['"](\\w+)['"]`);
const ASKED_CONSTANT = new RegExp(
  `${LOADER}(?:<[^(]*>)?\\(\\s*(\\w+)\\s*,?\\s*\\)`,
);

const constantValue = (code: string, constant: string): string | undefined =>
  code.match(new RegExp(`const ${constant}\\s*=\\s*['"](\\w+)['"]`))?.[1];

// The name may be written in the call, or in a constant the call takes
function askedName(code: string): string | undefined {
  const written = code.match(ASKED_NAME)?.[1];
  if (written !== undefined) return written;
  const constant = code.match(ASKED_CONSTANT)?.[1];
  return constant === undefined ? undefined : constantValue(code, constant);
}

// An exported const and what it is set to, up to the next export, a platform branch included
const EXPORTED_CONST = /export const (\w+)\b[^=]*?=([\s\S]*?)(?=\nexport\s|$)/g;
const LOADED_MODULE =
  /require(?:Optional)?NativeModule(?:<[^(]*>)?\(\s*(?:(['"])(\w+)\1|(\w+))\s*,?\s*\)/;

// Our export that holds a module -> the name it asks the runtime for
export function exportedModules(ownLoader: string): Record<string, string> {
  const named = [...ownLoader.matchAll(EXPORTED_CONST)].flatMap(
    ([, exported, initializer]) => {
      const loaded = initializer.match(LOADED_MODULE);
      if (loaded === null) return [];
      // Group 2 is a name written in the call, group 3 a constant the call takes
      const written: string | undefined = loaded[2];
      const constant: string | undefined = loaded[3];
      const name =
        written ??
        (constant === undefined
          ? undefined
          : constantValue(ownLoader, constant));
      return name === undefined ? [] : [[exported, name]];
    },
  );
  return Object.fromEntries(named);
}

// `files` pairs a path with its code, `ownLoader` is the code of our hand port's native module
export function nativeLoader(
  files: [string, string][],
  ownLoader: string,
): string {
  const loaders = files.filter(([, code]) => LOAD_CALL.test(code));
  const wanted = askedName(ownLoader);
  // Upstream may ask for an optional second module, and ours names the one that matters
  const asking =
    loaders.length > 1
      ? loaders.filter(([, code]) => askedName(code) === wanted)
      : loaders;
  if (asking.length !== 1) {
    const found = (asking.length > 0 ? asking : loaders).map(([file]) => file);
    throw new Error(
      `expected one file to load the native module, found: ${found.join(', ')}`,
    );
  }
  return asking[0][0];
}

const OWN_LOADER_PATH = /(?:^|\/)native-modules?(?:\/index(?:\.\w+)?)?\.tsx?$/;

// The code of the hand port's own file that asks the runtime for its module, none for a
// port that has no such file, as one built on other packages has not
export function ownLoaderOf(files: [string, string][]): string | undefined {
  const named = files.filter(([file]) => OWN_LOADER_PATH.test(file));
  if (named.length === 0) return undefined;
  const asking = named.filter(([, code]) => LOAD_CALL.test(code));
  if (asking.length === 0)
    throw new Error(
      'no native-module file of ours asks the runtime for a module',
    );
  return asking[0][1];
}

// Our surface folder holds it as `native-module(s).ts`, or in a `native-module/` folder
export const readOwnLoader = (surfaceDir: string): string | undefined =>
  ownLoaderOf(
    filesUnder(surfaceDir).map((file): [string, string] => [
      file,
      readFileSync(file, 'utf8'),
    ]),
  );

const SOURCE_EXTENSION = /\.[jt]sx?$/;

// Where the native file sits in a copy of upstream, with `X.native` taking the place of `X`
export const nativeUnitPath = (dir: string, nativeFile: string): string =>
  join(dir, nativeFile)
    .replace(PLATFORM_SUFFIX, '')
    .replace(SOURCE_EXTENSION, '');

const OWN_FUNCTION = /^export (async )?function /m;
const BARE_LOADER =
  /^(?:import [^\n]*\n|\s*\n)*export default requireNativeModule(?:<[^(]*>)?\(\s*['"]\w+['"]\s*\);?\s*$/;

// Files that load a native module and do nothing else, other than the one the oracle mocks.
// A module our port loads too stays out: the seam serves it, a stub would hide its fake
export function bareLoaders(
  files: [string, string][],
  mocked: string,
  served: string[] = [],
): string[] {
  return files
    .filter(
      ([file, code]) =>
        file !== mocked &&
        BARE_LOADER.test(code) &&
        !served.includes(askedName(code) ?? ''),
    )
    .map(([file]) => file);
}

export type IUpstreamModule = {
  nativeFile: string;
  // Relative to `source`, loaders of a native module the hand port has no twin of
  bareLoaders: string[];
  events: IListenerEvents;
  // The module's name, where the file wraps it in functions of its own
  wrappedModule?: string;
  // Our export that holds each native module our port loads -> its name
  moduleNames: Record<string, string>;
};

// That file, relative to `source`, and the events upstream subscribes to anywhere under it
export function readUpstream(
  source: string,
  ownLoader: string | undefined,
): IUpstreamModule {
  const files = filesUnder(source)
    .filter(file => UPSTREAM_SOURCE.test(file))
    .map((file): [string, string] => [file, readFileSync(file, 'utf8')]);
  const events = Object.assign(
    {},
    ...files.map(([, code]) => listenerEventsOf(code)),
  );
  // With no module of ours nothing is faked, and every loader upstream has stays bare
  if (ownLoader === undefined)
    return {
      nativeFile: '',
      bareLoaders: bareLoaders(files, '').map(file => relative(source, file)),
      events,
      moduleNames: {},
    };
  const loader = nativeLoader(files, ownLoader);
  const code = readFileSync(loader, 'utf8');
  const wrappedModule = OWN_FUNCTION.test(code) ? askedName(code) : undefined;
  const moduleNames = exportedModules(ownLoader);
  const others = bareLoaders(files, loader, Object.values(moduleNames)).map(
    file => relative(source, file),
  );
  return {
    nativeFile: relative(source, loader),
    bareLoaders: others,
    events,
    wrappedModule,
    moduleNames,
  };
}
