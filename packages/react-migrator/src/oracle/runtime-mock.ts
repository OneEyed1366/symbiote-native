// What a derived test does with the mocks of the runtime: `expo-modules-core` and `react-native`
import type { CallExpression, Node } from '@babel/types';
import { babelTypes as t, someNode } from '../source-graph.ts';
import type { IDeriveWalk, IFoundEdits } from './derive-walk.ts';
import { rangeOf, seamImport, textOf } from './edit-text.ts';

export const REACT_NATIVE = 'react-native';
export const RUNTIME = 'expo-modules-core';
export const ENGINE = '@symbiote-native/engine';
const PLATFORM = 'Platform';

// The fake under the runtime's loader, over the runtime mock the hand test wrote, if any
function loaderMock(
  plan: IDeriveWalk['plan'],
  fake: Pick<NonNullable<IDeriveWalk['faked']>, 'made' | 'names'>,
  runtime?: string,
): string {
  // Upstream takes more from the library than the hand mock gives, so it goes over the original
  const core =
    runtime === undefined
      ? 'await importOriginal()'
      : `{ ...(await importOriginal()), ...(await (${runtime})()) }`;
  const seam =
    fake.names === undefined
      ? `seamUnderLoader(${core}, '${plan.wrappedModule}', ${fake.made})`
      : `seamUnderModules(${core}, ${JSON.stringify(fake.names)}, ${fake.made})`;
  return `vi.mock('${RUNTIME}', async importOriginal => ${seamImport(plan)}.${seam})`;
}

// Where our port loads several modules, each export of a mock of its native file stands for one
export function modulesOf(
  plan: IDeriveWalk['plan'],
): Record<string, string> | undefined {
  const { moduleNames = {} } = plan;
  return Object.keys(moduleNames).length > 1 ? moduleNames : undefined;
}

const VITEST_VI = /import\s*{[^}]*\bvi\b[^}]*}\s*from\s*'vitest'/;

// A port with no native file has no module to fake, the libraries it builds on load their own
const inertNames = (
  plan: IDeriveWalk['plan'],
): Record<string, string> | undefined =>
  plan.nativeFile === '' ? {} : modulesOf(plan);

// A test that fakes nothing, of a package loading several modules: its entry loads them all
export function isInertRun(
  found: IFoundEdits,
  plan: IDeriveWalk['plan'],
): boolean {
  const isLoaderless = plan.nativeFile === '';
  const needsMock = found.usesEntry || found.imports.length === 0;
  const isFaked = found.mocks.length > 0 || found.isRuntimeFaked;
  return (
    !isFaked && (needsMock || isLoaderless) && inertNames(plan) !== undefined
  );
}

// Every module the port loads answers empty, since the test fakes none of them
export function inertLoaderPrelude(
  code: string,
  plan: IDeriveWalk['plan'],
): string {
  const names = inertNames(plan);
  if (names === undefined) return '';
  const mock = loaderMock(plan, { made: '{}', names });
  return `${VITEST_VI.test(code) ? '' : "import { vi } from 'vitest';\n"}${mock};\n`;
}

// Where the file wraps its module in functions, the mock of the module or of `core` is the fake
function loaderFake(walk: IDeriveWalk): IDeriveWalk['faked'] {
  const { plan, found, faked, coreMock } = walk;
  if (faked?.names !== undefined) return faked;
  const names = modulesOf(plan);
  if (plan.wrappedModule === undefined && names === undefined) return undefined;
  if (faked !== undefined) return faked;
  // A `core` mock a unit already took is no fake of the module
  if (coreMock === undefined || !found.mocks.includes(coreMock.edit))
    return undefined;
  const seam = `${seamImport(plan)}.${coreMock.seam}`;
  if (names === undefined) return { edit: coreMock.edit, made: seam };
  const made = `${seamImport(plan)}.seamOfEveryModule(${seam}, ${JSON.stringify(names)})`;
  return { edit: coreMock.edit, made, names };
}

// Run after the walk, since the hand test may mock the runtime on either side of our module
export function foldLoaderMock(walk: IDeriveWalk): void {
  const { code, plan, found, runtimeMock } = walk;
  const fake = loaderFake(walk);
  if (fake === undefined) return;
  const factory = runtimeMock?.arguments[1];
  const runtime = factory && textOf(code, factory);
  fake.edit.text = loaderMock(plan, fake, runtime);
  if (runtimeMock) found.others.push({ ...rangeOf(runtimeMock), text: '' });
}

// Upstream takes more from the library than our core, so the hand fake is laid over the original
export function overlayRuntimeMock(walk: IDeriveWalk): void {
  const { code, found, runtimeMock } = walk;
  const isFolded = loaderFake(walk) !== undefined;
  const factory = runtimeMock?.arguments[1];
  if (isFolded || factory === undefined) return;
  const kept = '...(await importOriginal())';
  const text = `async importOriginal => ({ ${kept}, ...(await (${textOf(code, factory)})()) })`;
  found.others.push({ ...rangeOf(factory), text });
}

// The factory of a hand mock, its `Platform` completed with a `select` as a phone's has
function completedFactory(walk: IDeriveWalk, factory: Node): string {
  const text = textOf(walk.code, factory);
  if (!fakesPlatform(factory)) return text;
  return `async () => ${seamImport(walk.plan)}.completePlatform(await (${text})())`;
}

// A port takes what `react-native` ships from its adapter, so the hand mock is laid over that too
export function overlayEdit(
  walk: IDeriveWalk,
  call: CallExpression,
  written: string,
): void {
  const { adapterModule } = walk.plan;
  const [, factory] = call.arguments;
  if (factory === undefined) return;
  const completed = completedFactory(walk, factory);
  const text = textOf(walk.code, factory);
  const mock =
    completed === text ? written : written.replace(text, () => completed);
  if (adapterModule === undefined) {
    if (mock !== written)
      walk.found.others.push({ ...rangeOf(call), text: mock });
    return;
  }
  const [verb] = written.split('(');
  const kept = '...(await importOriginal())';
  const faked = `...(await (${completed})())`;
  const overlay = `${verb}('${adapterModule}', async importOriginal => ({ ${kept}, ${faked} }))`;
  walk.found.others.push({ ...rangeOf(call), text: `${mock};\n${overlay}` });
}

// Upstream reads what our engine ships from `react-native`, a port from the engine as it is
export function engineMockEdit(
  walk: IDeriveWalk,
  call: CallExpression,
  written: string,
): void {
  const { plan, code, found } = walk;
  const [, factory] = call.arguments;
  if (factory === undefined) return;
  const [verb] = written.split('(');
  const faked = `...(await (${textOf(code, factory)})())`;
  if (plan.adapterModule !== undefined) {
    const kept = '...(await importOriginal())';
    const text = `${verb}('${ENGINE}', async importOriginal => ({ ${kept}, ${faked} }))`;
    found.others.push({ ...rangeOf(call), text });
    return;
  }
  walk.hasOwnReactNative = true;
  const { platformModule } = plan;
  const shipped =
    platformModule === undefined
      ? ''
      : `...(await import('${platformModule}')), `;
  const text = `${verb}('${REACT_NATIVE}', async () => ({ ${shipped}${faked} }))`;
  found.others.push({ ...rangeOf(call), text });
}

// `Platform` written as a property, or as a getter when the test switches `OS` between cases
const fakesPlatform = (factory: Node): boolean =>
  someNode(
    factory,
    node =>
      (t.isObjectProperty(node) || t.isObjectMethod(node)) &&
      t.isIdentifier(node.key, { name: PLATFORM }),
  );

// A run whose real `react-native` does not load takes what it ships from the module it names
function shippedPlatformEdit(walk: IDeriveWalk): void {
  const { code, plan, found } = walk;
  const { platformModule } = plan;
  // A test mocking nothing may not import `vi` at all, unless the inert loader brings it
  const isMocking = found.mocks.length > 0 || isInertRun(found, plan);
  if (platformModule === undefined || !isMocking) return;
  const shipped = `...(await import('${platformModule}'))`;
  const text = `\nvi.mock('${REACT_NATIVE}', async () => ({ ${shipped} }));\n`;
  found.others.push({ start: code.length, end: code.length, text });
}

// The library's `Platform` and the one of `react-native` report one device, so one fake is both
export function platformEdit(walk: IDeriveWalk): void {
  const { code, plan, found, runtimeMock, hasOwnReactNative } = walk;
  if (hasOwnReactNative) return;
  const factory = runtimeMock?.arguments[1];
  if (!runtimeMock || !factory || !fakesPlatform(factory)) {
    shippedPlatformEdit(walk);
    return;
  }
  const verb = textOf(code, runtimeMock.callee);
  const faked = `${PLATFORM}: (await (${textOf(code, factory)})()).${PLATFORM}`;
  const { adapterModule } = plan;
  // Upstream's gets the fake alone, since the real `react-native` does not load here
  const mock =
    adapterModule === undefined
      ? `${verb}('${REACT_NATIVE}', async () => ({ ${faked} }))`
      : `${verb}('${adapterModule}', async importOriginal => ({ ...(await importOriginal()), ${faked} }))`;
  const { end } = rangeOf(runtimeMock);
  found.others.push({ start: end, end, text: `;\n${mock}` });
}
