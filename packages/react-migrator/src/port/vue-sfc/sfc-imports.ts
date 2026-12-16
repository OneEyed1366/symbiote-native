// The imports a ported SFC needs, read off the bindings its setup and template use
import { dirname, relative } from 'node:path';
import type { Binding, NodePath } from '@babel/traverse';
import type {
  Program,
  Statement,
  TSTypeAnnotation,
  TSTypeElement,
} from '@babel/types';
import {
  DEFAULT_EXPORT as DEFAULT_NAME,
  NAMESPACE_IMPORT as NAMESPACE_NAME,
  PLATFORM_PART,
  babelTypes as t,
  importedNameOf,
  platformFilesOf,
  resolveModule,
} from '../../source-graph.ts';
import type { IReadFile } from '../../source-graph.ts';
import { printModule } from '../codegen.ts';
import type { ITypeCarrier } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { importOf } from '../native-views.ts';
import { TYPE_ONLY, isComponentName } from '../react-shapes.ts';
import type { IPortTarget } from '../targets.ts';

export const REACT_NATIVE_MODULE = 'react-native';
export { TYPE_ONLY };
export const IMPORT_BINDING = 'module';
// `Counter.svelte.ts` would hide behind the component `Counter.svelte`, a name with a dot cannot
export const RUNE_EXTENSION = '.runes.svelte.ts';

export type IFileExports = {
  values: string[];
  types: string[];
  components: string[];
  componentValues?: string[];
  defaultStatics?: Set<string>;
};

// `expo-modules-core` as installed, which some of a package's hooks are borrowed from
export type ILibrary = {
  dir: string;
  // Every name the library exports -> the file that declares it
  declaredIn: ReadonlyMap<string, string>;
  // The files among those that run on React
  hookFiles: ReadonlySet<string>;
};

// A hook `react-native` ships, under the name the adapter gives it. With a `field` the adapter
// ships a service instead, and the hook call reads that field of it
export type IHookTwin = { name: string; field?: string };

// What a port knows about the package while it walks it, dependencies first
export type IPackageState = {
  target: IPortTarget;
  // What a component file of this target is named
  sfcExtension: string;
  root: string;
  readFile: IReadFile;
  exportsOf: Map<string, IFileExports>;
  outPathOf: (sourceFile: string) => string;
  // Sources whose port holds a rune: `outPathOf` ends each of them with `.svelte.ts`
  runeModules: Set<string>;
  adapterModule: string;
  adapterExports: ReadonlySet<string>;
  adapterTypes: ReadonlySet<string>;
  // React Native types the adapter names other than `I<Name>`
  typeTwins: Readonly<Record<string, string>>;
  hookTwins: Readonly<Record<string, IHookTwin>>;
  intrinsicTags: ReadonlySet<string>;
  library: ILibrary | null;
  // Upstream package -> the package of ours that is already ported by hand, imported in its place
  siblings: Readonly<Record<string, string>>;
  // What each of those packages of ours exports, by its name in this repo
  siblingExports: Readonly<Record<string, ReadonlySet<string>>>;
};

export type ISfcScope = {
  file: string;
  program: NodePath<Program>;
  state: IPackageState;
  localComponents: ReadonlySet<string>;
  nativeLocals: ReadonlySet<string>;
  moduleSpecifier: string;
  moduleScriptTag: string;
  // The type names the script kept, which it imports beside its values
  typeNames: ReadonlySet<string>;
};

export function relativeSpecifier(fromOut: string, toOut: string): string {
  const path = relative(dirname(fromOut), toOut);
  return path.startsWith('.') ? path : `./${path}`;
}

// How the port of `file` imports the port of `target`
export function portSpecifier(
  file: string,
  target: string,
  state: IPackageState,
): string {
  const path = relativeSpecifier(
    state.outPathOf(file),
    state.outPathOf(target),
  );
  // Metro and tsc each choose the file of a pair, from its plain name
  return path.replace(PLATFORM_PART, '').replace(/\.ts$/, '');
}

// A platform file's component takes its platform too, as `Box.ios.vue`, or the pair would collide
export const sfcFileName = (
  name: string,
  modulePath: string,
  extension: string,
): string => `${name}${PLATFORM_PART.exec(modulePath)?.[0] ?? ''}${extension}`;

// A rune module lands as `.svelte.ts`, which an import written for its source does not name
export function runeSpecifier(
  file: string,
  source: string,
  state: IPackageState,
): string | null {
  const target = resolveModule(file, source);
  const isRuneModule = target !== null && state.runeModules.has(target);
  return isRuneModule ? portSpecifier(file, target, state) : null;
}

function importedNameOfBinding(binding: Binding): string {
  const { node } = binding.path;
  const isSpecifier =
    t.isImportSpecifier(node) ||
    t.isImportDefaultSpecifier(node) ||
    t.isImportNamespaceSpecifier(node);
  return isSpecifier
    ? importedNameOf(node)
    : refuse(`${binding.identifier.name} is no import`);
}

// `react-native` values the adapter ships come from the adapter, the rest stay on `react-native`
export function retargetSource(
  source: string,
  imported: string,
  state: IPackageState,
): string {
  const isAdapterValue =
    source === REACT_NATIVE_MODULE && state.adapterExports.has(imported);
  return isAdapterValue ? state.adapterModule : source;
}

function componentFile(
  scope: ISfcScope,
  source: string,
  imported: string,
): string | null {
  if (imported === DEFAULT_NAME) return null;
  const target = resolveModule(scope.file, source);
  const exported = target ? scope.state.exportsOf.get(target) : undefined;
  if (!target || !exported?.components.includes(imported)) return null;
  // A split component is reached through its module, where Metro chooses the platform
  if (platformFilesOf(target).length > 0) return null;
  const sourceOut = scope.state.outPathOf(scope.file);
  const componentOut = `${dirname(scope.state.outPathOf(target))}/${imported}${scope.state.sfcExtension}`;
  return relativeSpecifier(sourceOut, componentOut);
}

function namedImport(local: string, imported: string, source: string): string {
  if (imported === DEFAULT_NAME) return `import ${local} from '${source}';`;
  if (imported === NAMESPACE_NAME)
    return `import * as ${local} from '${source}';`;
  const specifier = imported === local ? local : `${imported} as ${local}`;
  return `import { ${specifier} } from '${source}';`;
}

function importLine(binding: Binding, local: string, scope: ISfcScope): string {
  const declaration = binding.path.parentPath?.node;
  if (!t.isImportDeclaration(declaration))
    return refuse(`import of ${local} has no declaration`);
  const source = declaration.source.value;
  if (scope.nativeLocals.has(local)) return `import '${source}';`;
  const imported = importedNameOfBinding(binding);
  const vueFile = componentFile(scope, source, imported);
  if (vueFile !== null) return `import ${local} from '${vueFile}';`;
  const isPackageComponent =
    isComponentName(local) &&
    !source.startsWith('.') &&
    source !== REACT_NATIVE_MODULE;
  if (isPackageComponent)
    refuse(`${local} from ${source} renders a React component`);
  const moved = runeSpecifier(scope.file, source, scope.state);
  return namedImport(
    local,
    imported,
    moved ?? retargetSource(source, imported, scope.state),
  );
}

// The `declare` that gives `name` a global, which Babel binds for a `const` and not a function
export function ambientStatementOf(
  program: NodePath<Program>,
  name: string,
): Statement | undefined {
  const { body } = program.node;
  return body.find(statement => {
    if (t.isTSDeclareFunction(statement)) return statement.id?.name === name;
    if (!t.isVariableDeclaration(statement) || statement.declare !== true)
      return false;
    const { declarations } = statement;
    return declarations.some(({ id }) => t.isIdentifier(id, { name }));
  });
}

// A `let` the component alone writes cannot be imported, so it moves into the component file
function takeOwnState(
  program: NodePath<Program>,
  name: string,
): Statement | null {
  const binding = program.scope.getBinding(name);
  if (binding?.kind !== 'let' || binding.constantViolations.length === 0)
    return null;
  const declaration = binding.path.parentPath;
  if (
    !declaration?.isVariableDeclaration() ||
    !declaration.parentPath.isProgram()
  )
    return null;
  const uses = [...binding.referencePaths, ...binding.constantViolations];
  const owners = new Set(
    uses.map(use => use.find(at => at.parentPath?.isProgram() === true)),
  );
  if (owners.size !== 1 || declaration.node.declarations.length !== 1)
    return null;
  const { node } = declaration;
  declaration.remove();
  return node;
}

function staticBindings({ body }: Program) {
  const fields = new Map<string, string>();
  const exported = body.find(node => t.isExportDefaultDeclaration(node));
  if (!exported || !t.isIdentifier(exported.declaration)) return fields;
  const owner = exported.declaration.name;
  for (const node of body) {
    if (
      !t.isExpressionStatement(node) ||
      !t.isAssignmentExpression(node.expression, { operator: '=' })
    )
      continue;
    const { left, right } = node.expression;
    if (
      !t.isMemberExpression(left, { computed: false }) ||
      !t.isIdentifier(left.object, { name: owner })
    )
      continue;
    if (t.isIdentifier(left.property) && t.isIdentifier(right))
      fields.set(left.property.name, right.name);
  }
  return fields;
}

// У заглушки и платформенного компонента должен совпадать экспорт одного и того же `Item`
export function alignStaticImports(
  program: NodePath<Program>,
  file: string,
  readFile: IReadFile,
) {
  if (PLATFORM_PART.test(file)) return;
  for (const [key, local] of staticBindings(program.node)) {
    const binding = program.scope.getBinding(local);
    if (!binding?.path.isImportDefaultSpecifier()) continue;
    const names = new Set(
      platformFilesOf(file).map(source =>
        staticBindings(readFile(source).program).get(key),
      ),
    );
    const [name] = names;
    if (names.size === 1 && name && !program.scope.hasBinding(name))
      program.scope.rename(local, name);
  }
}

// Сначала учитываем все имена, т.к. явный экспорт может идти после `default`
export function reExportStatics(
  program: NodePath<Program>,
  file: string,
  state: IPackageState,
): void {
  const { body } = program.node;
  const exports = body.filter(node => t.isExportNamedDeclaration(node));
  for (const { source, exportKind, specifiers } of exports) {
    if (!source || exportKind === TYPE_ONLY) continue;
    const hasDefault = specifiers.some(
      spec =>
        t.isExportSpecifier(spec) &&
        spec.exportKind !== TYPE_ONLY &&
        t.isIdentifier(spec.local, { name: DEFAULT_NAME }),
    );
    if (!hasDefault) continue;
    const target = resolveModule(file, source.value);
    if (!target) continue;
    for (const name of state.exportsOf.get(target)?.defaultStatics ?? []) {
      if (
        program.scope.hasOwnBinding(name) ||
        isListedExport(program.node, name, true)
      )
        continue;
      specifiers.push(
        t.exportSpecifier(t.identifier(name), t.identifier(name)),
      );
    }
  }
}

// Whether an export list already hands the name on as it is
export const isListedExport = (
  program: Program,
  name: string,
  includeAliases = false,
): boolean =>
  program.body.some(
    node =>
      t.isExportNamedDeclaration(node) &&
      node.specifiers.some(
        each =>
          t.isExportSpecifier(each) &&
          (includeAliases || each.local.name === name) &&
          t.isIdentifier(each.exported, { name }),
      ),
  );

// The alias or interface of this module by that name
export function typeDeclarationOf(program: NodePath<Program>, name: string) {
  return program.get('body').find(statement => {
    const { node } = statement;
    const declared = t.isExportNamedDeclaration(node) ? node.declaration : node;
    const isType =
      t.isTSTypeAliasDeclaration(declared) ||
      t.isTSInterfaceDeclaration(declared);
    return isType && declared.id.name === name;
  });
}

export function typeMembers(node: Statement): TSTypeElement[] | null {
  if (t.isTSInterfaceDeclaration(node)) return node.body.body;
  if (!t.isTSTypeAliasDeclaration(node)) return null;
  return t.isTSTypeLiteral(node.typeAnnotation)
    ? node.typeAnnotation.members
    : null;
}

// Vue reads a type whose members are all written out, none inherited: null for any other
export function writtenMembers(
  declared: TSTypeAnnotation | null,
  program: NodePath<Program>,
): TSTypeElement[] | null {
  const annotated = declared?.typeAnnotation;
  if (t.isTSTypeLiteral(annotated)) return annotated.members;
  const reference = t.isTSTypeReference(annotated) ? annotated.typeName : null;
  const found =
    t.isIdentifier(reference) && typeDeclarationOf(program, reference.name);
  const statement = found ? found.node : null;
  const node = t.isExportNamedDeclaration(statement)
    ? statement.declaration
    : statement;
  if (
    !node ||
    (t.isTSInterfaceDeclaration(node) && Boolean(node.extends?.length))
  )
    return null;
  return typeMembers(node);
}

// Every name a type under `root` refers to, an `extends` clause included
export function namedTypes(root: Program): Set<string> {
  const named = new Set<string>();
  t.traverseFast(root, node => {
    const referred = t.isTSTypeReference(node) ? node.typeName : null;
    const name = t.isTSExpressionWithTypeArguments(node)
      ? node.expression
      : referred;
    if (t.isIdentifier(name)) named.add(name.name);
  });
  return named;
}

// The aliases and interfaces this module keeps to itself and no longer refers to
export function unreadTypes(program: Program): string[] {
  const named = namedTypes(program);
  return program.body.flatMap(node => {
    const isType =
      t.isTSTypeAliasDeclaration(node) || t.isTSInterfaceDeclaration(node);
    return isType && !named.has(node.id.name) ? [node.id.name] : [];
  });
}

// A script can name a type of this module, one of a module beside it, one TypeScript ships, or
// one the adapter exports
export function typeCarrier(
  program: NodePath<Program>,
  into: Set<string>,
): ITypeCarrier {
  return names => {
    const { body } = program.node;
    const isForeign = names.some(name => {
      const source = importOf(body, name)?.source.value;
      return source !== undefined && !/^(\.|@symbiote-native\/)/.test(source);
    });
    if (!isForeign) for (const name of names) into.add(name);
    return !isForeign;
  };
}

// The types a script kept, each brought in by a line that loads nothing at run time
function typeImports(scope: ISfcScope, values: ReadonlySet<string>) {
  const lines: string[] = [];
  const declaredHere: string[] = [];
  const { body } = scope.program.node;
  for (const name of [...scope.typeNames].sort()) {
    if (values.has(name)) continue;
    // Babel binds no name of an `import type`, so the declaration is looked up by hand
    const declaration = importOf(body, name);
    const specifier = declaration?.specifiers.find(
      ({ local }) => local.name === name,
    );
    if (declaration && specifier) {
      const { value } = declaration.source;
      const imported = importedNameOf(specifier);
      const moved = runeSpecifier(scope.file, value, scope.state);
      const source = moved ?? retargetSource(value, imported, scope.state);
      lines.push(
        namedImport(name, imported, source).replace(/^import /, 'import type '),
      );
    } else if (typeDeclarationOf(scope.program, name)) declaredHere.push(name);
  }
  if (declaredHere.length > 0) {
    lines.push(
      `import type { ${declaredHere.join(', ')} } from '${scope.moduleSpecifier}';`,
    );
  }
  return { lines, declaredHere };
}

// One line per name: a component file, a package import, or a name from the file's own module
export function sfcImportLines(
  names: ReadonlySet<string>,
  scope: ISfcScope,
): { lines: string[]; fromModule: string[]; moduleScript: string } {
  const lines: string[] = [];
  const fromModule: string[] = [];
  const globals: string[] = [];
  for (const name of [...names].sort()) {
    if (scope.localComponents.has(name)) {
      lines.push(`import ${name} from './${name}${scope.state.sfcExtension}';`);
      continue;
    }
    // A global no module holds, or state only this component writes: the file declares it itself
    const own =
      ambientStatementOf(scope.program, name) ??
      takeOwnState(scope.program, name);
    if (own) {
      globals.push(printModule(own));
      continue;
    }
    const binding = scope.program.scope.getBinding(name);
    if (binding === undefined) continue;
    if (binding.kind === IMPORT_BINDING)
      lines.push(importLine(binding, name, scope));
    else fromModule.push(name);
  }
  if (fromModule.length > 0) {
    lines.push(
      `import { ${fromModule.join(', ')} } from '${scope.moduleSpecifier}';`,
    );
  }
  const types = typeImports(scope, names);
  lines.push(...types.lines);
  fromModule.push(...types.declaredHere);
  const declared = `${scope.moduleScriptTag}\n${globals.join('\n')}\n</script>\n\n`;
  return {
    lines,
    fromModule,
    moduleScript: globals.length > 0 ? declared : '',
  };
}
