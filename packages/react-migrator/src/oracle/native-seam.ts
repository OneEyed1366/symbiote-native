// The one fake that stands where upstream loads its native module, for upstream and for a copy
import { parse } from '@babel/parser';
import { babelTypes as t, traverse } from '../source-graph.ts';
// Its side effect gives a derived test the `window` a React Native host has
import './expo-core.stand-in.ts';

// Listener function name of upstream -> the native event it subscribes to
export type IListenerEvents = Record<string, string>;

type ISeam = {
  default: Record<string, unknown> & {
    addListener: (event: string, listener: unknown) => { remove: () => void };
  };
};

export function listenerEventsOf(code: string): IListenerEvents {
  const events: IListenerEvents = {};
  traverse(parse(code, { sourceType: 'module', plugins: ['typescript'] }), {
    CallExpression(path) {
      const { callee, arguments: args } = path.node;
      const [event] = args;
      if (
        !t.isMemberExpression(callee) ||
        !t.isIdentifier(callee.property, { name: 'addListener' })
      )
        return;
      const owner = path.getFunctionParent()?.node;
      const bound = t.isIdentifier(event)
        ? path.scope.getBinding(event.name)?.path.node
        : undefined;
      const name = t.isVariableDeclarator(bound) ? bound.init : event;
      if (
        t.isFunctionDeclaration(owner) &&
        owner.id &&
        t.isStringLiteral(name)
      ) {
        events[owner.id.name] = name.value;
      }
    },
  });
  return events;
}

const ASYNC_SUFFIX = 'Async';

// Our `fooAsync` is upstream's native `foo` where upstream names the call without the suffix
function withoutAsyncSuffix(mocked: object): Record<string, unknown> {
  const entries = Object.entries(mocked).flatMap(([name, value]) =>
    name.endsWith(ASYNC_SUFFIX)
      ? [[name.slice(0, -ASYNC_SUFFIX.length), value]]
      : [],
  );
  return Object.fromEntries(entries);
}

// A hand test mocks our `core`: its listener functions answer by the events upstream passes
export function seamFromCoreMock(
  mocked: object,
  events: IListenerEvents,
): ISeam {
  return {
    default: {
      ...withoutAsyncSuffix(mocked),
      ...mocked,
      addListener(event, listener) {
        const name = Object.keys(events).find(each => events[each] === event);
        const subscribe: unknown =
          name === undefined ? undefined : Reflect.get(mocked, name);
        if (typeof subscribe !== 'function') {
          throw new Error(
            `no listener of the mock takes the native event ${event}`,
          );
        }
        return subscribe(listener);
      },
    },
  };
}

type ILoaderName = 'requireNativeModule' | 'requireOptionalNativeModule';

type ILoader = (name: string) => unknown;

type ILoaderSeam = Record<ILoaderName, ILoader>;

// A module the fakes name is theirs, any other is the runtime's to load
function loaderSeam(
  core: object,
  fakeOf: (asked: string) => unknown,
  isEmptyKnown = false,
): ILoaderSeam {
  const under =
    (loader: ILoaderName): ILoader =>
    asked => {
      const faked = fakeOf(asked);
      if (faked !== undefined) return faked;
      const real: unknown = Reflect.get(core, loader);
      if (typeof real === 'function') return real(asked);
      if (isEmptyKnown) return {};
      // A device without an optional module answers null, as the runtime does
      if (loader === 'requireOptionalNativeModule') return null;
      throw new Error(`no fake loads the native module ${asked}`);
    };
  return {
    ...core,
    requireNativeModule: under('requireNativeModule'),
    requireOptionalNativeModule: under('requireOptionalNativeModule'),
  };
}

// The fake goes under the loader, so the functions upstream wraps around its module run too
export function seamUnderLoader(
  core: object,
  moduleName: string,
  mocked: object,
): ILoaderSeam {
  const { default: faked } = seamFromModuleMock(mocked);
  return loaderSeam(core, asked => (asked === moduleName ? faked : undefined));
}

// Every member answers with one function, which can be called and extended as a class
function inertModule(): object {
  const member = function inert() {};
  return new Proxy(
    {},
    { get: (_, key) => (key === 'then' ? undefined : member) },
  );
}

// Where our port loads several modules: each export of the mock is the module it stands for
// A module the mock names no export for is on the phone all the same, so it answers empty
export function seamUnderModules(
  core: object,
  names: Record<string, string>,
  mocked: object,
): ILoaderSeam {
  const fakes = new Map<string, unknown>();
  for (const [exported, moduleName] of Object.entries(names)) {
    const faked: unknown = Reflect.get(mocked, exported);
    const isFake = typeof faked === 'object' && faked !== null;
    fakes.set(moduleName, isFake ? faked : {});
  }
  // A port with no module of its own has libraries that extend the members of theirs as they load
  const isPortless = Object.keys(names).length === 0;
  const fakeOf = (asked: string): unknown =>
    fakes.get(asked) ?? (isPortless ? inertModule() : undefined);
  // A library upstream imports loads modules of its own, which the phone has as well
  return loaderSeam(core, fakeOf, true);
}

// A mock of our `core` has no export per module, so each module the package loads answers with it
export function seamOfEveryModule(
  seam: ISeam,
  names: Record<string, string>,
): Record<string, ISeam['default']> {
  const entries = Object.keys(names).map(exported => [exported, seam.default]);
  return Object.fromEntries(entries);
}

// A core test mocks our native-module file: its one object is the module, a constant is not
export function seamFromModuleMock(mocked: object): { default: unknown } {
  const names = Object.keys(mocked);
  const modules = names.filter(name => {
    const value = Reflect.get(mocked, name);
    return typeof value === 'object' && value !== null;
  });
  if (modules.length !== 1) {
    throw new Error(
      `a native module mock must have one export, found: ${names.join(', ')}`,
    );
  }
  return { default: Reflect.get(mocked, modules[0]) };
}

type IPlatformSpec = Record<string, unknown>;

// What `Platform.select` takes for the `OS` the test has set at the call: its own branch,
// then `native`, then `default`
const selectOn =
  (platform: object) =>
  (spec: IPlatformSpec): unknown => {
    const os: unknown = Reflect.get(platform, 'OS');
    const own = typeof os === 'string' ? spec[os] : undefined;
    return own ?? spec.native ?? spec.default;
  };

// The test's own object stays the prototype, so an `OS` it changes later reads as changed
function withSelect(platform: unknown): unknown {
  if (typeof platform !== 'object' || platform === null) return platform;
  if (typeof Reflect.get(platform, 'select') === 'function') return platform;
  return Object.create(platform, { select: { value: selectOn(platform) } });
}

// A hand `Platform` stands for a phone's, which has `select` and a `Linking` beside it,
// and the libraries upstream imports read both
export function completePlatform(mock: IPlatformSpec): IPlatformSpec {
  const platform: unknown = mock.Platform;
  if (typeof platform !== 'object' || platform === null) return mock;
  const completed: IPlatformSpec = Object.defineProperties(
    {},
    Object.getOwnPropertyDescriptors(mock),
  );
  // A getter on the mock is read at each import, as the test left it
  Object.defineProperty(completed, 'Platform', {
    get: () => withSelect(mock.Platform),
    enumerable: true,
  });
  if (!('Linking' in mock)) completed.Linking = {};
  return completed;
}
