// Sorts a file's top-level statements to their rule: component, context, hook, kept, or refused
import type { NodePath } from '@babel/traverse';
import type {
  File,
  FunctionDeclaration,
  Function as IFunction,
  Program,
  Statement,
  TSTypeElement,
} from '@babel/types';
import { DEFAULT_EXPORT, babelTypes as t, importedNameOf, traverse } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import { PORT_STATUS, PortRefusal, refuse } from '../ledger.ts';
import type { IPortEntry } from '../ledger.ts';
import {
  NAMESPACE,
  REACT_MODULE,
  containsJsx,
  isComponentName,
  isCreateContext,
  isFunctionValue,
  isHookName,
  unwrapComponent,
} from '../react-shapes.ts';
import type { IReactBindings } from '../react-shapes.ts';
import type { ITsxPrinter } from '../vue-tsx/component.ts';
import { BRIDGE_METHOD, PORT_RUNTIME, rewriteComposable } from './hooks.ts';
import type { IHookRules, IPortRuntime, IReactivity, IVueApi } from './hooks.ts';
import { TYPE_ONLY } from './sfc-imports.ts';

const BRIDGE_FACTORY = PORT_RUNTIME.contextBridge;
const DISPLAY_NAME = 'displayName';
// Members of a props type Vue does not take as props; each goes with its React type
export const FRAMEWORK_MEMBERS: ReadonlyMap<string, string> = new Map([
  ['children', 'children is the default slot, not a prop'],
  ['ref', 'ref is a template ref, not a prop'],
]);
const LEDGER_LABEL_LENGTH = 60;
const BRIDGE_MEMBERS: ReadonlySet<string> = new Set(Object.values(BRIDGE_METHOD));

export type IComponentSite = {
  name: string;
  statement: NodePath<Statement>;
  fn: NodePath<IFunction>;
  isExported: boolean;
};

export type IFileRun = {
  file: string;
  program: NodePath<Program>;
  react: IReactBindings;
  contexts: Set<string>;
  components: IComponentSite[];
  entries: IPortEntry[];
  moduleApis: Set<IVueApi>;
  runtime: Set<IPortRuntime>;
  reactivity: IReactivity;
  portFactory: (fn: NodePath<FunctionDeclaration>, rules: IHookRules) => string[];
  // For a target whose bridge cannot make the `Consumer` component, so an export of it is one
  portConsumer?: (name: string, context: string) => Statement;
  // The target's own imports the rewritten module needs, read after every statement is ported
  importLines: () => string[];
  print: ITsxPrinter | null;
  // A target that names hooks its own way renames them once every statement is ported
  renameHooks?: (program: NodePath<Program>) => void;
};

// What a target brings to a file's run
export type ITargetRun = Pick<
  IFileRun,
  'moduleApis' | 'reactivity' | 'portFactory' | 'portConsumer' | 'importLines' | 'print' | 'renameHooks'
> &
  // A target whose reactivity copies a helper hands over the set it notes that in
  Partial<Pick<IFileRun, 'runtime'>>;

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

// Only value imports of `react` are rewritten; a type import stays, as it compiles away
export function reactBindings(program: NodePath<Program>): Map<string, string> {
  const react = new Map<string, string>();
  for (const statement of program.node.body) {
    if (!t.isImportDeclaration(statement) || statement.source.value !== REACT_MODULE) continue;
    if (statement.importKind === TYPE_ONLY) continue;
    for (const specifier of statement.specifiers) {
      const imported = importedNameOf(specifier);
      react.set(specifier.local.name, imported === DEFAULT_EXPORT ? NAMESPACE : imported);
    }
  }
  return react;
}

function declarationOf(statement: Statement): Statement | undefined {
  if (!t.isExportNamedDeclaration(statement)) return statement;
  return statement.declaration ?? undefined;
}

export function declaredName(statement: Statement): string {
  const declaration = declarationOf(statement);
  if (t.isVariableDeclaration(declaration)) {
    return declaration.declarations
      .map((each) => (t.isIdentifier(each.id) ? each.id.name : ''))
      .join(',');
  }
  const isNamed =
    t.isFunctionDeclaration(declaration) ||
    t.isClassDeclaration(declaration) ||
    t.isTSTypeAliasDeclaration(declaration) ||
    t.isTSInterfaceDeclaration(declaration);
  return isNamed && declaration.id ? declaration.id.name : '';
}

function isDisplayNameAssignment(statement: Statement): boolean {
  if (!t.isExpressionStatement(statement)) return false;
  const { expression } = statement;
  return (
    t.isAssignmentExpression(expression) &&
    t.isMemberExpression(expression.left) &&
    t.isIdentifier(expression.left.property, { name: DISPLAY_NAME })
  );
}

// `if (isDev) { X.displayName = 'X' }` names a React devtools entry; Vue has no such field
function isDisplayNameBlock(statement: Statement): boolean {
  if (isDisplayNameAssignment(statement)) return true;
  if (!t.isIfStatement(statement) || statement.alternate) return false;
  const { consequent } = statement;
  const body = t.isBlockStatement(consequent) ? consequent.body : [consequent];
  return body.every(isDisplayNameAssignment);
}

function innerDeclaration(statement: NodePath<Statement>): NodePath<Statement> {
  if (!statement.isExportNamedDeclaration()) return statement;
  const declaration = statement.get('declaration');
  return declaration.isStatement() ? declaration : statement;
}

// `const useX = () => {}` is the hook `function useX() {}` is, the form the hook rules take
function hookAsFunction(declaration: NodePath<Statement>): NodePath<Statement> {
  if (!declaration.isVariableDeclaration() || declaration.node.declarations.length !== 1) return declaration;
  const [{ id, init }] = declaration.node.declarations;
  if (!t.isIdentifier(id) || !isHookName(id.name) || !isFunctionValue(init)) return declaration;
  const body = t.isBlockStatement(init.body) ? init.body : t.blockStatement([t.returnStatement(init.body)]);
  const fn = t.functionDeclaration(t.identifier(id.name), init.params, body);
  fn.async = init.async;
  fn.returnType = init.returnType;
  fn.typeParameters = init.typeParameters;
  declaration.scope.removeBinding(id.name);
  const [replaced] = declaration.replaceWith(fn);
  return replaced;
}

function componentFunction(
  declaration: NodePath<Statement>,
  run: IFileRun,
): NodePath<IFunction> | null {
  if (declaration.isFunctionDeclaration()) {
    const name = declaration.node.id?.name ?? '';
    return isComponentName(name) && containsJsx(declaration.node) ? declaration : null;
  }
  if (!declaration.isVariableDeclaration()) return null;
  const [declarator] = declaration.get('declarations');
  const init = declarator?.get('init');
  const id = declarator?.node.id;
  if (!init?.isExpression() || !t.isIdentifier(id) || !isComponentName(id.name)) return null;
  const fn = unwrapComponent(init, run.react);
  return fn && containsJsx(fn.node) ? fn : null;
}

// `createContext<T>(fallback)` becomes `createContextBridge<T>('Name', fallback)`
function portContext(declaration: NodePath<Statement>, run: IFileRun): boolean {
  if (!declaration.isVariableDeclaration()) return false;
  const [declarator] = declaration.node.declarations;
  const call = declarator?.init;
  if (!declarator || !t.isIdentifier(declarator.id) || !t.isCallExpression(call)) return false;
  if (!isCreateContext(call, run.react)) return false;
  const [fallback] = call.arguments;
  const name = declarator.id.name;
  const fallbackValue = t.isExpression(fallback) ? fallback : t.identifier('undefined');
  const bridge = t.callExpression(t.identifier(BRIDGE_FACTORY), [t.stringLiteral(name), fallbackValue]);
  bridge.typeParameters = call.typeParameters ?? null;
  declarator.init = bridge;
  run.contexts.add(name);
  run.runtime.add(BRIDGE_FACTORY);
  return true;
}

// `const X = Ctx.Consumer` over a context of this file, where the target makes the component
function portConsumerAlias(declaration: NodePath<Statement>, run: IFileRun): boolean {
  if (run.portConsumer === undefined || !declaration.isVariableDeclaration()) return false;
  const [declarator, ...others] = declaration.node.declarations;
  const init = declarator?.init;
  if (others.length > 0 || !t.isIdentifier(declarator?.id) || !t.isMemberExpression(init)) return false;
  const { object, property } = init;
  if (!t.isIdentifier(object) || !run.contexts.has(object.name)) return false;
  if (!t.isIdentifier(property, { name: BRIDGE_METHOD.consumer })) return false;
  const { name } = declarator.id;
  declaration.scope.removeBinding(name);
  declaration.replaceWith(run.portConsumer(name, object.name));
  return true;
}

function typeMembers(node: Statement): TSTypeElement[] | null {
  if (t.isTSInterfaceDeclaration(node)) return node.body.body;
  if (!t.isTSTypeAliasDeclaration(node)) return null;
  return t.isTSTypeLiteral(node.typeAnnotation) ? node.typeAnnotation.members : null;
}

function frameworkNoteOf(member: TSTypeElement): string | undefined {
  if (!t.isTSPropertySignature(member) || !t.isIdentifier(member.key)) return undefined;
  return FRAMEWORK_MEMBERS.get(member.key.name);
}

function dropFrameworkMembers(declaration: NodePath<Statement>): string[] {
  const members = typeMembers(declaration.node);
  if (!members) return [];
  const notes = members.flatMap((member) => frameworkNoteOf(member) ?? []);
  const kept = members.filter((member) => frameworkNoteOf(member) === undefined);
  members.splice(0, members.length, ...kept);
  return notes;
}

function refuseLeftoverReact(statement: NodePath<Statement>, run: IFileRun): void {
  statement.traverse({
    Identifier(path) {
      if (path.isReferencedIdentifier() && run.react.has(path.node.name)) {
        refuse(`React API ${path.node.name} has no rule`);
      }
    },
    MemberExpression(path) {
      const { object, property } = path.node;
      const isContextMember = t.isIdentifier(object) && run.contexts.has(object.name);
      const member = t.isIdentifier(property) ? property.name : '';
      const isUnbuilt = member === BRIDGE_METHOD.consumer && !run.reactivity.hasContextConsumer;
      if (isContextMember && (isUnbuilt || !BRIDGE_MEMBERS.has(member))) {
        refuse(`context member ${member} has no rule`);
      }
    },
  });
}

// Returns notes for the ledger; a component is only collected here and ported by the file step
export function portStatement(statement: NodePath<Statement>, run: IFileRun): string[] {
  if (isDisplayNameBlock(statement.node)) {
    statement.remove();
    return [];
  }
  const declaration = hookAsFunction(innerDeclaration(statement));
  const fn = componentFunction(declaration, run);
  if (fn !== null) {
    const isExported = statement.isExportNamedDeclaration();
    run.components.push({ name: declaredName(declaration.node), statement, fn, isExported });
    return [];
  }
  if (portContext(declaration, run) || portConsumerAlias(declaration, run)) return [];
  const hookName = declaration.isFunctionDeclaration() ? (declaration.node.id?.name ?? '') : '';
  const rules = { react: run.react, vueApis: run.moduleApis, runtime: run.runtime, reactivity: run.reactivity };
  const notes: string[] = [];
  if (declaration.isFunctionDeclaration() && isHookName(hookName)) {
    rewriteComposable(declaration, rules);
  } else if (declaration.isFunctionDeclaration() && containsJsx(declaration.node)) {
    notes.push(...run.portFactory(declaration, rules));
  } else if (containsJsx(statement.node)) {
    refuse('JSX outside a component or a component factory: no rule');
  }
  notes.push(...dropFrameworkMembers(declaration));
  refuseLeftoverReact(statement, run);
  return notes;
}

// What writing the ledger takes of a file's run, so a port with no reactivity rules records too
type ILedgerRun = Pick<IFileRun, 'file' | 'components' | 'entries'>;

function record(run: ILedgerRun, name: string, notes: string[], reason?: string): void {
  const status = reason === undefined ? PORT_STATUS.ported : PORT_STATUS.refused;
  run.entries.push({ file: run.file, name, status, ...(reason ? { reason } : {}), notes });
}

// A refusal drops the whole statement and lands in the ledger with its reason
export function guarded(run: ILedgerRun, statement: NodePath<Statement>, work: () => string[]) {
  const name = declaredName(statement.node);
  try {
    const notes = work();
    // A collected component is recorded where it is printed, with the outcome of that
    const isCollected = run.components.some((site) => site.statement === statement);
    if (name !== '' && !isCollected) record(run, name, notes);
  } catch (error) {
    if (!(error instanceof PortRefusal)) throw error;
    const label = name || printCode(statement.node).slice(0, LEDGER_LABEL_LENGTH);
    record(run, label, [], error.message);
    statement.remove();
  }
}
