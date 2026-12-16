// Sorts a file's top-level statements to their rule: component, context, hook, kept, or refused
import type { NodePath } from '@babel/traverse';
import type {
  File,
  FunctionDeclaration,
  Function as IFunction,
  Identifier,
  Program,
  Statement,
  TSTypeElement,
} from '@babel/types';
import { babelTypes as t, traverse } from '../../source-graph.ts';
import { classAsFunction, hoistClassStatics } from '../class-components.ts';
import type { IKeptPort } from '../class-components.ts';
import { printCode } from '../codegen.ts';
import { PORT_STATUS, PortRefusal, refuse } from '../ledger.ts';
import type { IPortEntry } from '../ledger.ts';
import {
  NAMESPACE,
  reactBindings,
  REACT_MODULE,
  containsJsx,
  isComponentName,
  isCreateContext,
  isFunctionValue,
  isHeadless,
  isHookName,
  reactImportOf,
  unwrapComponent,
  exportUnwrapped,
  dropDisplayNameBlock,
  isDisplayNameBlock,
} from '../react-shapes.ts';
import {
  isChildrenTyped,
  isDataType,
  lowerChildReads,
  retypeElements,
  rootNativeTypes,
} from '../react-types.ts';
import { dropDangling } from '../dropped-references.ts';
import { memoDerivedLocals } from './body-derived.ts';
import { effectRenderChecks } from './render-checks.ts';
import type { ITsxComponentInput, ITsxPrinter } from '../vue-tsx/component.ts';
import { rewriteComposable } from './composables.ts';
import { BRIDGE_METHOD, PORT_RUNTIME } from './hooks.ts';
import type {
  IHookRules,
  IPortRuntime,
  IReactivity,
  IVueApi,
} from './hooks.ts';
import { isListedExport, typeMembers } from './sfc-imports.ts';

const BRIDGE_FACTORY = PORT_RUNTIME.contextBridge;
const CHILDREN_MEMBER = 'children';
// Members of a props type Vue does not take as props; each goes with its React type
export const FRAMEWORK_MEMBERS: ReadonlyMap<string, string> = new Map([
  [CHILDREN_MEMBER, 'children is the default slot, not a prop'],
  ['ref', 'ref is a template ref, not a prop'],
]);
const LEDGER_LABEL_LENGTH = 60;
const BRIDGE_MEMBERS: ReadonlySet<string> = new Set(
  Object.values(BRIDGE_METHOD),
);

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
  // True once the module holds a rune, which only a `.svelte.ts` file compiles
  hasRunes?: () => boolean;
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
  | 'hasRunes'
> &
  // A target whose reactivity copies a helper hands over the set it notes that in
  Partial<Pick<IFileRun, 'runtime' | 'portKept'>>;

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

export { reactBindings };

function keepsChildren(run: IFileRun, scope: NodePath): boolean {
  return (
    isChildrenTyped(run) ||
    (scope.isStatement() && run.hookInputTypes.has(declaredName(scope.node)))
  );
}

// A type import of `react` is read here too: `ReactElement` is a type wherever it comes from
function retypeReactElements(run: IFileRun, scope: NodePath): void {
  const twins = {
    ...run.reactivity,
    isChildrenTyped: keepsChildren(run, scope),
  };
  retypeElements(scope, reactBindings(run.program, true), twins);
}

// A component's return type is not printed, so only its params and body name an element type
export function retypeComponent(run: IFileRun, { fn }: IComponentSite): void {
  for (const part of [...fn.get('params'), fn.get('body')])
    retypeReactElements(run, part);
}

// The forms the rules read: `React.useX()` as a named hook, a class static as an assignment
export function hoistReactForms(program: NodePath<Program>): void {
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

function innerDeclaration(statement: NodePath<Statement>): NodePath<Statement> {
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

// A hook picked from others has no alias type: the target returns what the alias does not say
function untypeHookValue(id: Identifier): void {
  const { typeAnnotation } = id;
  if (
    t.isTSTypeAnnotation(typeAnnotation) &&
    t.isTSTypeReference(typeAnnotation.typeAnnotation)
  ) {
    id.typeAnnotation = null;
  }
}

// `const useX = () => {}` is the hook `function useX() {}` is, the form the hook rules take
function hookAsFunction(declaration: NodePath<Statement>): NodePath<Statement> {
  if (
    !declaration.isVariableDeclaration() ||
    declaration.node.declarations.length !== 1
  )
    return declaration;
  const [{ id, init }] = declaration.node.declarations;
  if (!t.isIdentifier(id) || !isHookName(id.name)) return declaration;
  if (!isFunctionValue(init)) {
    untypeHookValue(id);
    return declaration;
  }
  const body = t.isBlockStatement(init.body)
    ? init.body
    : t.blockStatement([t.returnStatement(init.body)]);
  const fn = t.functionDeclaration(t.identifier(id.name), init.params, body);
  fn.async = init.async;
  fn.returnType = init.returnType;
  fn.typeParameters = init.typeParameters;
  declaration.scope.removeBinding(id.name);
  const [replaced] = declaration.replaceWith(fn);
  return replaced;
}

const rendersAnything = (fn: IFunction): boolean =>
  containsJsx(fn) || isHeadless(fn);

function componentFunction(
  declaration: NodePath<Statement>,
  run: IFileRun,
): NodePath<IFunction> | null {
  if (declaration.isFunctionDeclaration()) {
    const name = declaration.node.id?.name ?? '';
    return isComponentName(name) && rendersAnything(declaration.node)
      ? declaration
      : null;
  }
  if (!declaration.isVariableDeclaration()) return null;
  const [declarator] = declaration.get('declarations');
  const init = declarator?.get('init');
  const id = declarator?.node.id;
  if (!init?.isExpression() || !t.isIdentifier(id) || !isComponentName(id.name))
    return null;
  const fn = unwrapComponent(init, run.react);
  return fn && rendersAnything(fn.node) ? fn : null;
}

// `createContext<T>(fallback)` becomes `createContextBridge<T>('Name', fallback)`
function portContext(declaration: NodePath<Statement>, run: IFileRun): boolean {
  if (!declaration.isVariableDeclaration()) return false;
  const [declarator] = declaration.node.declarations;
  const call = declarator?.init;
  if (
    !declarator ||
    !t.isIdentifier(declarator.id) ||
    !t.isCallExpression(call)
  )
    return false;
  if (!isCreateContext(call, run.react)) return false;
  const [fallback] = call.arguments;
  const name = declarator.id.name;
  const fallbackValue = t.isExpression(fallback)
    ? fallback
    : t.identifier('undefined');
  const bridge = t.callExpression(t.identifier(BRIDGE_FACTORY), [
    t.stringLiteral(name),
    fallbackValue,
  ]);
  bridge.typeParameters = call.typeParameters ?? null;
  declarator.init = bridge;
  run.contexts.add(name);
  run.runtime.add(BRIDGE_FACTORY);
  return true;
}

// `const X = Ctx.Consumer` over a context of this file, where the target makes the component
function portConsumerAlias(
  declaration: NodePath<Statement>,
  run: IFileRun,
): boolean {
  if (run.portConsumer === undefined || !declaration.isVariableDeclaration())
    return false;
  const [declarator, ...others] = declaration.node.declarations;
  const init = declarator?.init;
  if (
    others.length > 0 ||
    !t.isIdentifier(declarator?.id) ||
    !t.isMemberExpression(init)
  )
    return false;
  const { object, property } = init;
  if (!t.isIdentifier(object) || !run.contexts.has(object.name)) return false;
  if (!t.isIdentifier(property, { name: BRIDGE_METHOD.consumer })) return false;
  const { name } = declarator.id;
  declaration.scope.removeBinding(name);
  declaration.replaceWith(run.portConsumer(name, object.name));
  return true;
}

// A target that takes `children` as a prop keeps the member, the others read it as a slot
function frameworkNoteOf(
  member: TSTypeElement,
  isChildrenProp: boolean,
): string | undefined {
  if (!t.isTSPropertySignature(member) || !t.isIdentifier(member.key))
    return undefined;
  const { name } = member.key;
  return isChildrenProp && name === CHILDREN_MEMBER
    ? undefined
    : FRAMEWORK_MEMBERS.get(name);
}

function dropFrameworkMembers(
  declaration: NodePath<Statement>,
  run: IFileRun,
): string[] {
  const members = typeMembers(declaration.node);
  if (!members) return [];
  const isChildrenProp = keepsChildren(run, declaration);
  const notes = members.flatMap(
    member => frameworkNoteOf(member, isChildrenProp) ?? [],
  );
  const kept = members.filter(
    member => frameworkNoteOf(member, isChildrenProp) === undefined,
  );
  members.splice(0, members.length, ...kept);
  return notes;
}

function refuseLeftoverReact(
  statement: NodePath<Statement>,
  run: IFileRun,
): void {
  statement.traverse({
    Identifier(path) {
      if (!path.isReferencedIdentifier()) return;
      const imported = reactImportOf(path, path.node.name, run.react);
      if (imported === undefined) return;
      // `import('x').Name` names that module's export, whatever the file imports as `Name`
      if (path.parentPath.isTSImportType()) return;
      // A name `react` gave that the port's runtime gives now
      const isOurs = [...run.runtime].some(name => name === path.node.name);
      if (!isDataType(path, imported, run.program.node) && !isOurs) {
        refuse(`React API ${path.node.name} has no rule`);
      }
    },
    MemberExpression(path) {
      const { object, property } = path.node;
      const isContextMember =
        t.isIdentifier(object) && run.contexts.has(object.name);
      const member = t.isIdentifier(property) ? property.name : '';
      const isUnbuilt =
        member === BRIDGE_METHOD.consumer && !run.reactivity.hasContextConsumer;
      if (isContextMember && (isUnbuilt || !BRIDGE_MEMBERS.has(member))) {
        refuse(`context member ${member} has no rule`);
      }
    },
  });
}

// What a static member stood for is reached by its own name from here on
function exportByName(
  statement: NodePath<Statement>,
  name: string,
  run: IFileRun,
): void {
  const site = run.components.find(each => each.name === name);
  if (site !== undefined) {
    site.isExported = true;
    return;
  }
  const declared = statement.scope.getBinding(name)?.path;
  if (declared?.isImportSpecifier() || declared?.isImportDefaultSpecifier()) {
    const specifier = t.exportSpecifier(t.identifier(name), t.identifier(name));
    if (!isListedExport(run.program.node, name))
      statement.insertBefore(t.exportNamedDeclaration(null, [specifier]));
    return;
  }
  const target = declared?.isVariableDeclarator()
    ? declared.parentPath
    : declared;
  if (!target?.isDeclaration())
    return refuse(`${name} is no declaration of this module`);
  if (!target.parentPath?.isExportNamedDeclaration())
    target.replaceWith(t.exportNamedDeclaration(target.node));
}

// `Bar.reset = reset` hangs a function on a component, which a file of its own cannot carry
function dropComponentStatic(
  statement: NodePath<Statement>,
  run: IFileRun,
): string[] | null {
  const expression = statement.isExpressionStatement()
    ? statement.node.expression
    : null;
  if (!t.isAssignmentExpression(expression)) return null;
  const { left, right } = expression;
  if (
    !t.isMemberExpression(left) ||
    !t.isIdentifier(left.object) ||
    !t.isIdentifier(left.property)
  )
    return null;
  const owner = left.object.name;
  const component = run.components.find(site => site.name === owner);
  if (!component) return null;
  const member = `${owner}.${left.property.name}`;
  if (!t.isIdentifier(right))
    return refuse(`${member} is no function of this module: no rule`);
  exportByName(statement, right.name, run);
  const { body } = run.program.node;
  if (
    component.isDefault ||
    body.some(
      node =>
        t.isExportDefaultDeclaration(node) &&
        t.isIdentifier(node.declaration, { name: owner }),
    )
  )
    (run.defaultStatics ??= new Set()).add(right.name);
  statement.remove();
  return [`${member} is the export ${right.name}`];
}

// A hook, a factory, or markup no rule takes: kept apart so `portStatement` reads as its steps
function portByShape(
  declaration: ReturnType<typeof classAsFunction>,
  run: IFileRun,
  holdsJsx: boolean,
  factorySource?: IFactorySource,
): string[] {
  const { react, moduleApis: vueApis, runtime, reactivity } = run;
  const rules = { react, vueApis, runtime, reactivity };
  if (
    declaration.isFunctionDeclaration() &&
    isHookName(declaration.node.id?.name ?? '')
  ) {
    effectRenderChecks(declaration.node, react);
    rewriteComposable(declaration, rules);
    return [];
  }
  if (!holdsJsx) return [];
  if (declaration.isFunctionDeclaration())
    return run.portFactory(declaration, rules, factorySource);
  return refuse('JSX outside a component or a component factory: no rule');
}

// Returns notes for the ledger; a component is only collected here and ported by the file step
export function portStatement(
  statement: NodePath<Statement>,
  run: IFileRun,
  keepsJsx = false,
  factorySource?: IFactorySource,
): string[] {
  exportUnwrapped(statement, run.react);
  if (dropDangling(statement, run.entries)) return [];
  if (isDisplayNameBlock(statement.node)) {
    dropDisplayNameBlock(statement);
    return [];
  }
  const declaration = classAsFunction(
    hookAsFunction(innerDeclaration(statement)),
    run.react,
  );
  const fn = componentFunction(declaration, run);
  if (fn !== null) {
    memoDerivedLocals(fn, run.react);
    const isExported = statement.isExportNamedDeclaration();
    const isDefault = statement.isExportDefaultDeclaration();
    run.components.push({
      name: declaredName(declaration.node),
      statement,
      fn,
      isExported,
      isDefault,
    });
    return [];
  }
  if (portContext(declaration, run) || portConsumerAlias(declaration, run))
    return [];
  const dropped = dropComponentStatic(statement, run);
  if (dropped !== null) return dropped;
  const notes = portByShape(
    declaration,
    run,
    !keepsJsx && containsJsx(statement.node),
    factorySource,
  );
  notes.push(...dropFrameworkMembers(declaration, run));
  lowerChildReads(statement, run);
  retypeReactElements(run, statement);
  refuseLeftoverReact(statement, run);
  return notes;
}

// What writing the ledger takes of a file's run, so a port with no reactivity rules records too
type ILedgerRun = Pick<IFileRun, 'file' | 'components' | 'entries'>;

function record(
  run: ILedgerRun,
  name: string,
  notes: string[],
  reason?: string,
): void {
  const status =
    reason === undefined ? PORT_STATUS.ported : PORT_STATUS.refused;
  run.entries.push({
    file: run.file,
    name,
    status,
    ...(reason ? { reason } : {}),
    notes,
  });
}

// A refusal drops the whole statement and lands in the ledger with its reason
export function guarded(
  run: ILedgerRun,
  statement: NodePath<Statement>,
  work: () => string[],
) {
  const name = declaredName(statement.node);
  try {
    const notes = work();
    // A collected component is recorded where it is printed, with the outcome of that
    const isCollected = run.components.some(
      site => site.statement === statement,
    );
    if (name !== '' && !isCollected) record(run, name, notes);
  } catch (error) {
    if (!(error instanceof PortRefusal)) throw error;
    const label =
      name || printCode(statement.node).slice(0, LEDGER_LABEL_LENGTH);
    record(run, label, [], error.message);
    statement.remove();
  }
}
