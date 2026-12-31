// A hand test of our port turned into a test of upstream or of a generated copy
import { join } from 'node:path';
import { parse } from '@babel/parser';
import type {
  CallExpression,
  ImportDeclaration,
  Node,
  StringLiteral,
  TemplateLiteral,
} from '@babel/types';
import { babelTypes as t, traverse } from '../source-graph.ts';
import type { IDerivePlan, IDeriveWalk, IFoundEdits } from './derive-walk.ts';

export type { IDerivePlan } from './derive-walk.ts';
import type { IEdit } from './edit-text.ts';
import { foldNested, rangeOf, seamImport, textOf } from './edit-text.ts';
import { twinOf } from './file-twin.ts';
import { spelledImport, spelledSpecifier } from './import-names.ts';
import {
  ENGINE,
  foldLoaderMock,
  inertLoaderPrelude,
  isInertRun,
  modulesOf,
  overlayEdit,
  overlayRuntimeMock,
  platformEdit,
  REACT_NATIVE,
  RUNTIME,
  engineMockEdit,
} from './runtime-mock.ts';
import { moveStrays, splitStrayLoad, strayLoadEdit } from './stray-edits.ts';
import { unitMockOf } from './unit-mock.ts';

// A file the oracle's scenarios share, which stays itself in every run
const FIXTURE = /\.(fixture(\.svelte)?|test-helper)$/;
const TARGET_MOUNT = /\/mount-target\.fixture$/;
const COMPONENT_MOUNT = /\/mount-component-target\.fixture$/;
const CORE_FOLDER = 'core';
const NATIVE_MODULE_FILE = /^native-modules?$/;

const isRelative = (specifier: string): boolean => specifier.startsWith('.');

const twinInTarget = (walk: IDeriveWalk, specifier: string) =>
  twinOf(specifier, walk.plan.targetFiles ?? [], walk.plan.nativeFile);

// Where our angular port calls a hook
const SERVICE_CALL = /^inject\((\w+)Service\)\s*\.connect$/;
const SERVICE_HELD = /^inject\((\w+)Service\)$/;
const ANGULAR_COMPILER = "import '@angular/compiler';\n";
// Where our svelte test reads the source of a rune of ours, and where it compiles it
const RUNE_READ =
  /^readFileSync\(\s*join\(\s*__dirname,\s*'[\w.-]+\.svelte\.ts'/;
const RUNE_COMPILE = /^compileSvelteModuleFile\(/;
// The import a probe component of that test makes from the compiled rune
const PROBE_IMPORT =
  /import\s*\{([^}]*)\}\s*from\s*'\.\/[\w.-]+\.svelte\.mjs'/g;
// `doMock` is how a case sets a mock up for the imports it makes itself
const MOCK_CALL = /^vi\.(mock|doMock)\(/;

// The names of one import as the target exports them, and the edits that spell them so
function nameEdits(
  node: ImportDeclaration,
  plan: IDerivePlan,
): { names: string[]; edits: IEdit[] } {
  const names: string[] = [];
  const edits: IEdit[] = [];
  for (const specifier of node.specifiers) {
    if (!t.isImportSpecifier(specifier)) continue;
    const local = specifier.local.name;
    const spelled = spelledSpecifier(specifier, plan);
    names.push(spelled.split(' ')[0]);
    if (spelled !== local) edits.push({ ...rangeOf(specifier), text: spelled });
  }
  return { names, edits };
}

// The import a probe component, written as a template string, makes from our rune by path
const PROBE_RUNE_IMPORT =
  /import\s*\{([^}]*)\}\s*from\s*'(\.\/[\w.-]+\.svelte)'/g;

// Where a test compiles such a probe, the rune it imports is the copy's own, found by its names
function probeEdits(walk: IDeriveWalk, node: TemplateLiteral): void {
  if (!walk.plan.hasCompiledRunes) return;
  for (const quasi of node.quasis) {
    const { start } = rangeOf(quasi);
    for (const found of quasi.value.raw.matchAll(PROBE_RUNE_IMPORT)) {
      const [whole, listed, specifier] = found;
      const at = start + found.index + whole.length - specifier.length - 1;
      const edit = {
        start: at,
        end: at + specifier.length,
        text: walk.plan.unitFile,
      };
      walk.found.imports.push(edit);
      walk.found.usesEntry = true;
      const names = listed.split(',').map(name => name.trim());
      walk.imported.push({
        names: names.filter(Boolean),
        point: file => {
          edit.text = file;
        },
      });
    }
  }
}

const reExportOf = (file: string): string =>
  JSON.stringify(`export * from '${file}';`);

// The module the test writes as the compiled rune hands on the copy instead
function runeEdit(walk: IDeriveWalk, range: ReturnType<typeof rangeOf>): void {
  const edit = { ...range, text: reExportOf(walk.plan.unitFile) };
  walk.found.imports.push(edit);
  walk.found.usesEntry = true;
  // The probe the test compiles imports from that module, so it says what is taken
  const names = [...walk.code.matchAll(PROBE_IMPORT)].flatMap(([, listed]) =>
    listed.split(',').map(name => name.trim()),
  );
  walk.imported.push({
    names: names.filter(Boolean),
    point: file => {
      edit.text = reExportOf(file);
    },
  });
}

// The edit that sends one import path to its file in the target, or to the entry
function retarget(
  walk: IDeriveWalk,
  node: Parameters<typeof rangeOf>[0],
  specifier: string,
): IEdit {
  const twin = twinInTarget(walk, specifier);
  if (twin === undefined) walk.found.usesEntry = true;
  return { ...rangeOf(node), text: `'${twin ?? walk.plan.unitFile}'` };
}

// A mock of one of our files moves with it, a mock of `core` or the native module becomes the seam
function mockEdit(
  walk: IDeriveWalk,
  call: CallExpression,
  mocked: string,
): void {
  const twin = twinInTarget(walk, mocked);
  if (twin !== undefined) {
    const moved = { ...rangeOf(call.arguments[0]), text: `'${twin}'` };
    walk.found.others.push(moved);
    return;
  }
  const { code, plan } = walk;
  const [, factory] = call.arguments;
  if (factory === undefined)
    throw new Error(`the mock of ${mocked} has no factory`);
  // A factory that is async answers with a promise, which the seam is made from only once settled
  const isAsync = t.isFunction(factory) && factory.async;
  const made = `${isAsync ? 'await ' : ''}(${textOf(code, factory)})()`;
  // A file of ours the factory imports loads the runtime the mock stands for, so it is left out
  t.traverseFast(factory, node => {
    if (!t.isCallExpression(node) || !t.isImport(node.callee)) return;
    const [first] = node.arguments;
    if (!t.isStringLiteral(first) || !isRelative(first.value)) return;
    walk.found.others.push({ ...rangeOf(node), text: '({})' });
  });
  const last = mocked.split('/').pop() ?? '';
  const isNativeFile = NATIVE_MODULE_FILE.test(last);
  if (last !== CORE_FOLDER && !isNativeFile) {
    throw new Error(`no rule for a mock of ${mocked}`);
  }
  const seam =
    last === CORE_FOLDER
      ? `seamFromCoreMock(${made}, ${JSON.stringify(plan.events)})`
      : `seamFromModuleMock(${made})`;
  const text = `vi.mock('${plan.nativeFile}', async () => ${seamImport(plan)}.${seam})`;
  const edit = { ...rangeOf(call), text };
  walk.found.mocks.push(edit);
  if (isNativeFile) {
    walk.faked = { edit, made, names: modulesOf(plan) };
  } else walk.coreMock = { edit, call, seam };
}

// The mock moves to the unit as written, so the seam made for it is dropped
function foldUnitMock(walk: IDeriveWalk): void {
  const { plan, found, coreMock, imported } = walk;
  if (coreMock === undefined || walk.loadsEntryLater) return;
  const { declaredIn = {}, nativeFile } = plan;
  const names = imported.map(each => each.names);
  const placed = unitMockOf(coreMock.call, names, { declaredIn, nativeFile });
  if (placed === undefined) return;
  found.mocks = found.mocks.filter(edit => edit !== coreMock.edit);
  const [mocked] = coreMock.call.arguments;
  found.others.push({ ...rangeOf(mocked), text: `'${placed.unit}'` });
  imported.forEach((each, at) => each.point(placed.homes[at]));
  found.usesEntry = false;
}

// What only the angular and svelte spellings of our hand tests ask for
function dialectEdits(walk: IDeriveWalk, call: CallExpression): void {
  const { code, plan, found } = walk;
  const written = textOf(code, call);
  // The callee alone is replaced, so what the test connects with stays where it is
  const called = textOf(code, call.callee);
  const injected = called.replace(SERVICE_CALL, 'inject$1');
  if (plan.hasInjectedHooks && injected !== called)
    found.others.push({ ...rangeOf(call.callee), text: injected });
  // A service held as it is, and connected later, stands for the hook it was made from
  const held = written.replace(SERVICE_HELD, '{ connect: inject$1 }');
  if (plan.hasInjectedHooks && held !== written)
    found.others.push({ ...rangeOf(call), text: held });
  if (!plan.hasCompiledRunes) return;
  if (RUNE_READ.test(written))
    found.others.push({ ...rangeOf(call), text: "''" });
  if (RUNE_COMPILE.test(written)) runeEdit(walk, rangeOf(call));
}

// A package of ours named in upstream's run is spelled as upstream names its own
function siblingEdit(walk: IDeriveWalk, path: StringLiteral): void {
  const upstream = walk.plan.siblings?.[path.value];
  if (upstream !== undefined)
    walk.found.others.push({ ...rangeOf(path), text: `'${upstream}'` });
}

// Kept apart from the walk so each reads on its own: every edit one call asks for
function callEdits(walk: IDeriveWalk, call: CallExpression): void {
  dialectEdits(walk, call);
  const [first] = call.arguments;
  if (!t.isStringLiteral(first)) return;
  const written = textOf(walk.code, call);
  const isMock = MOCK_CALL.test(written);
  if (isMock || t.isImport(call.callee)) siblingEdit(walk, first);
  if (isMock && first.value === REACT_NATIVE) {
    walk.hasOwnReactNative = true;
    overlayEdit(walk, call, written);
  }
  if (isMock && first.value === ENGINE) engineMockEdit(walk, call, written);
  if (isMock && first.value === RUNTIME) {
    walk.runtimeMock = call;
    walk.found.isRuntimeFaked = true;
  }
  if (!isRelative(first.value)) return;
  if (t.isImport(call.callee)) {
    // An `import()` sent to the entry is noted, as the walk cannot see what it takes from there
    const twin = twinInTarget(walk, first.value);
    if (twin === undefined) walk.loadsEntryLater = true;
    walk.found.imports.push(retarget(walk, first, first.value));
  } else if (isMock) mockEdit(walk, call, first.value);
}

// A fixture or helper of the test stays its own file, but a scenario's mount is the target's
function importedFileEdits(walk: IDeriveWalk, node: ImportDeclaration): void {
  const { value } = node.source;
  siblingEdit(walk, node.source);
  if (!isRelative(value)) return;
  if (!FIXTURE.test(value)) {
    importEdits(walk, node);
    return;
  }
  const { plan } = walk;
  // A scenario asks for a mount under one name, and each run puts its own there
  let file = join(plan.sourceDir, value);
  if (TARGET_MOUNT.test(value)) file = plan.mountModule;
  if (COMPONENT_MOUNT.test(value)) file = plan.componentMountModule;
  walk.found.others.push({ ...rangeOf(node.source), text: `'${file}'` });
}

// `const { a } = await import('./x')` takes its names as the target spells them, as an import does
function loadedNameEdits(
  walk: IDeriveWalk,
  call: CallExpression,
  declarator: Node | null | undefined,
  declaration?: Node | null,
): void {
  const [first] = call.arguments;
  const isLoad = t.isImport(call.callee) && t.isStringLiteral(first);
  if (!isLoad || !isRelative(first.value)) return;
  if (!t.isVariableDeclarator(declarator) || !t.isObjectPattern(declarator.id))
    return;
  const taken = declarator.id.properties.flatMap(each =>
    t.isObjectProperty(each) && t.isIdentifier(each.key) ? [each.key.name] : [],
  );
  strayLoadEdit(walk, first, taken);
  splitStrayLoad(walk, declaration, declarator.id);
  for (const property of declarator.id.properties) {
    if (!t.isObjectProperty(property) || !t.isIdentifier(property.key))
      continue;
    const { name } = property.key;
    const [exported] = spelledImport(name, name, walk.plan).split(' ');
    if (exported === name) continue;
    const edit = property.shorthand
      ? { ...rangeOf(property), text: `${exported}: ${name}` }
      : { ...rangeOf(property.key), text: exported };
    walk.found.others.push(edit);
  }
}

// One import of a file of our package, sent to the target, its strays to the files that hold them
function importEdits(walk: IDeriveWalk, node: ImportDeclaration): void {
  const usedEntry = walk.found.usesEntry;
  const source = retarget(walk, node.source, node.source.value);
  const { names, edits } = nameEdits(node, walk.plan);
  const point = (file: string): void => {
    source.text = `'${file}'`;
  };
  walk.imported.push({ names, point });
  const moved = moveStrays(walk, node);
  // Every name went to its own file, so the import the entry would take is gone
  if (moved?.length === 1) {
    walk.found.usesEntry = usedEntry;
    walk.found.imports.push(...moved);
    return;
  }
  walk.found.imports.push(source, ...(moved ?? edits));
}

// Finding the edits is kept apart from checking and applying them, so each reads on its own
function findEdits(code: string, plan: IDerivePlan): IFoundEdits {
  const none = {
    mocks: [],
    imports: [],
    others: [],
    usesEntry: false,
    isRuntimeFaked: false,
  };
  const walk: IDeriveWalk = { code, plan, found: none, imported: [] };
  traverse(
    parse(code, {
      sourceType: 'module',
      plugins: ['typescript', 'jsx', 'decorators-legacy'],
    }),
    {
      ImportDeclaration: path => importedFileEdits(walk, path.node),
      CallExpression(path) {
        callEdits(walk, path.node);
        const holder = path.parentPath?.parentPath;
        loadedNameEdits(
          walk,
          path.node,
          path.parentPath?.parent,
          holder?.parent,
        );
      },
      TemplateLiteral: path => probeEdits(walk, path.node),
    },
  );
  // A unit takes a `core` mock first, and what stays is the fake the loader folds in
  foldUnitMock(walk);
  foldLoaderMock(walk);
  overlayRuntimeMock(walk);
  platformEdit(walk);
  return walk.found;
}

export function deriveTest(code: string, plan: IDerivePlan): string {
  const found = findEdits(code, plan);
  const { mocks, imports, others, usesEntry, isRuntimeFaked } = found;
  // A test that reaches only files of their own may never touch the native module
  const needsMock = usesEntry || imports.length === 0;
  const isInert = isInertRun(found, plan);
  // With no native file of the port's own there is nothing for a test to fake
  const hasNativeFile = plan.nativeFile !== '';
  const isUnfaked =
    mocks.length === 0 && needsMock && !isRuntimeFaked && hasNativeFile;
  if (mocks.length > 1 || (isUnfaked && !isInert)) {
    throw new Error(
      `expected one mock of \`core\` or of the native-module file, found ${mocks.length}`,
    );
  }
  if (imports.length === 0)
    throw new Error('the test imports nothing to retarget');
  // The copy's adapter ships partly compiled, which a framework-free test never prepares for
  const prelude = plan.hasInjectedHooks ? ANGULAR_COMPILER : '';
  const inert = isInert ? inertLoaderPrelude(code, plan) : '';
  // Applied from the end, so an earlier range keeps its place
  const edited = foldNested(code, [...mocks, ...imports, ...others])
    .sort((a, b) => b.start - a.start)
    .reduce(
      (out, edit) => out.slice(0, edit.start) + edit.text + out.slice(edit.end),
      code,
    );
  return `${prelude}${inert}${edited}`;
}
