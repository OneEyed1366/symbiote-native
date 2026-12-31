import type { NodePath } from '@babel/traverse';
import type {
  File,
  FunctionDeclaration,
  Function as IFunction,
  Identifier,
  Program,
  Statement,
} from '@babel/types';
import { babelTypes as t, traverse } from '../../source-graph.ts';
import { hoistClassStatics } from '../class-components.ts';
import type { IKeptPort } from '../class-components.ts';
import { refuse } from '../ledger.ts';
import type { IPortEntry } from '../ledger.ts';
import {
  NAMESPACE,
  reactBindings,
  REACT_MODULE,
  isFunctionValue,
  isHookName,
} from '../react-shapes.ts';
import { rootNativeTypes } from '../react-types.ts';
import { hookFallback, type IHookSource } from './hook-twin.ts';
import {
  classifyReanimatedHooks,
  reanimatedRequiredParams,
  restoreDependencies,
} from '../reanimated-hooks.ts';
import type { ITsxComponentInput, ITsxPrinter } from '../vue-tsx/component.ts';
import type {
  IHookRules,
  IPortRuntime,
  IReactivity,
  IVueApi,
} from './hooks.ts';

export type IComponentSite = {
  name: string;
  statement: NodePath<Statement>;
  fn: NodePath<IFunction>;
  isExported: boolean;
  // `export default function Name`, not a named export
  isDefault: boolean;
};

type IFactorySource = Pick<ITsxComponentInput, 'file' | 'readFile' | 'tagOf'>;

export type IFileRun = {
  file: string;
  program: NodePath<Program>;
  hookInputTypes: ReadonlySet<string>;
  // A lowered class adds the hooks it calls
  react: Map<string, string>;
  contexts: Set<string>;
  components: IComponentSite[];
  defaultStatics?: Set<string>;
  entries: IPortEntry[];
  moduleApis: Set<IVueApi>;
  runtime: Set<IPortRuntime>;
  reactivity: IReactivity;
  portFactory: (
    fn: NodePath<FunctionDeclaration>,
    rules: IHookRules,
    source?: IFactorySource,
  ) => string[];
  // For a target whose bridge cannot make the `Consumer` component, so an export of it is one
  portConsumer?: (name: string, context: string) => Statement;
  // The target's own imports the rewritten module needs, read after every statement is ported
  importLines: () => string[];
  print: ITsxPrinter | null;
  // A target that names hooks its own way renames them once every statement is ported
  renameHooks?: (program: NodePath<Program>) => void;
  // Lowers top-level component-factory calls into classes before imports are rewritten
  portFactoryCalls?: (
    program: NodePath<Program>,
    file: string,
    readFile: IHookSource['readFile'],
  ) => void;
  // True once the module holds a rune, which only a `.svelte.ts` file compiles
  hasRunes?: () => boolean;
  // False for template targets with a custom printer, so derived branches keep JSX in templates
  hasJsxExpressions?: boolean;
  // A target that cannot make the component of a kept class at run time writes it out
  portKept?: IKeptPort;
};

// What a target brings to a file's run
export type ITargetRun = Pick<
  IFileRun,
  | 'moduleApis'
  | 'reactivity'
  | 'portFactory'
  | 'portConsumer'
  | 'importLines'
  | 'print'
  | 'renameHooks'
  | 'portFactoryCalls'
  | 'hasRunes'
> &
  // A target whose reactivity copies a helper hands over the set it notes that in
  Partial<Pick<IFileRun, 'runtime' | 'portKept' | 'hasJsxExpressions'>>;

export function programOf(ast: File): NodePath<Program> {
  let program: NodePath<Program> | null = null;
  traverse(ast, {
    Program(path) {
      program = path;
      path.stop();
    },
  });
  return program ?? refuse('file without a program');
}

// The forms the rules read: `React.useX()` as a named hook, a class static as an assignment
export function hoistReactForms(
  program: NodePath<Program>,
  source: IHookSource,
): void {
  classifyReanimatedHooks(program, source);
  rootNativeTypes(program);
  const react = reactBindings(program);
  hoistClassStatics(program, react);
  const namespaces = new Set<string>();
  for (const [local, imported] of react) {
    if (imported === NAMESPACE) namespaces.add(local);
  }
  if (namespaces.size === 0) return;
  const hoisted = new Set<string>();
  program.traverse({
    CallExpression(call) {
      const { callee } = call.node;
      if (!t.isMemberExpression(callee) || callee.computed) return;
      if (!t.isIdentifier(callee.object) || !namespaces.has(callee.object.name))
        return;
      if (!t.isIdentifier(callee.property) || !isHookName(callee.property.name))
        return;
      const hook = callee.property.name;
      if (!hoisted.has(hook) && call.scope.hasBinding(hook)) return;
      call.node.callee = t.identifier(hook);
      hoisted.add(hook);
    },
  });
  if (hoisted.size === 0) return;
  const specifiers = [...hoisted].map(hook =>
    t.importSpecifier(t.identifier(hook), t.identifier(hook)),
  );
  program.unshiftContainer(
    'body',
    t.importDeclaration(specifiers, t.stringLiteral(REACT_MODULE)),
  );
  program.scope.crawl();
}

function declarationOf(statement: Statement): Statement | undefined {
  if (t.isExportNamedDeclaration(statement))
    return statement.declaration ?? undefined;
  if (!t.isExportDefaultDeclaration(statement)) return statement;
  const { declaration } = statement;
  return t.isFunctionDeclaration(declaration) ||
    t.isClassDeclaration(declaration)
    ? declaration
    : undefined;
}

export function declaredName(statement: Statement): string {
  const declaration = declarationOf(statement);
  if (t.isVariableDeclaration(declaration)) {
    return declaration.declarations
      .map(each => (t.isIdentifier(each.id) ? each.id.name : ''))
      .join(',');
  }
  const isNamed =
    t.isFunctionDeclaration(declaration) ||
    t.isClassDeclaration(declaration) ||
    t.isTSEnumDeclaration(declaration) ||
    t.isTSTypeAliasDeclaration(declaration) ||
    t.isTSInterfaceDeclaration(declaration);
  return isNamed && declaration.id ? declaration.id.name : '';
}

export function innerDeclaration(
  statement: NodePath<Statement>,
): NodePath<Statement> {
  if (
    !statement.isExportNamedDeclaration() &&
    !statement.isExportDefaultDeclaration()
  )
    return statement;
  const declaration = statement.get('declaration');
  return !Array.isArray(declaration) && declaration.isStatement()
    ? declaration
    : statement;
}

// Recover omitted parameters before `Parameters` and `ReturnType` capture the signature
function restoreHookContext(
  site: NodePath,
  id: Identifier,
  fn: FunctionDeclaration,
): void {
  const annotation = id.typeAnnotation;
  if (fn.typeParameters || !t.isTSTypeAnnotation(annotation)) return;
  const type = annotation.typeAnnotation;
  restoreDependencies(site, fn, type);
  if (!t.isTSTypeReference(type) && !t.isTSTypeQuery(type)) return;
  const utility = (name: string) =>
    t.tsTypeReference(
      t.identifier(name),
      t.tsTypeParameterInstantiation([t.cloneNode(type)]),
    );
  const required = reanimatedRequiredParams(type, site) ?? fn.params.length;
  for (const [index, param] of fn.params.entries()) {
    if (!t.isIdentifier(param) || param.typeAnnotation) continue;
    if (index >= required) param.optional = true;
    const key = t.tsLiteralType(t.numericLiteral(index));
    param.typeAnnotation = t.tsTypeAnnotation(
      t.tsIndexedAccessType(utility('Parameters'), key),
    );
  }
  fn.returnType ??= t.tsTypeAnnotation(utility('ReturnType'));
}

// `const useX = () => {}` is the hook `function useX() {}` is, the form the hook rules take
export function hookAsFunction(
  declaration: NodePath<Statement>,
  source?: IHookSource,
): NodePath<Statement> {
  if (
    !declaration.isVariableDeclaration() ||
    declaration.node.declarations.length !== 1
  )
    return declaration;
  const [{ id, init: value }] = declaration.node.declarations;
  if (!t.isIdentifier(id) || !isHookName(id.name)) return declaration;
  const init =
    source && t.isIdentifier(value)
      ? (hookFallback(declaration, id, value, source) ?? value)
      : value;
  if (!isFunctionValue(init)) {
    // A hook picked from others has no alias type: the target returns what the alias does not say
    if (
      (!t.isIdentifier(init) || isHookName(init.name)) &&
      t.isTSTypeAnnotation(id.typeAnnotation) &&
      t.isTSTypeReference(id.typeAnnotation.typeAnnotation)
    ) {
      id.typeAnnotation = null;
    }
    return declaration;
  }
  const body = t.isBlockStatement(init.body)
    ? init.body
    : t.blockStatement([t.returnStatement(init.body)]);
  const fn = t.functionDeclaration(t.identifier(id.name), init.params, body);
  fn.async = init.async;
  fn.returnType = init.returnType;
  fn.typeParameters = init.typeParameters;
  restoreHookContext(declaration, id, fn);
  declaration.scope.removeBinding(id.name);
  const [replaced] = declaration.replaceWith(fn);
  return replaced;
}
