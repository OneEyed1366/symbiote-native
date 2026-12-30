// Cohesive statement handlers split from `statements.ts` to keep both files small
import type { NodePath } from '@babel/traverse';
import type { FunctionDeclaration, Statement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import { PORT_STATUS, PortRefusal, refuse } from '../ledger.ts';
import {
  isFunctionValue,
  isHookName,
  isWrapperCall,
  unwrapComponent,
  type IReactBindings,
} from '../react-shapes.ts';
import { assignedComponent } from '../assigned-component.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';
import { rewriteComposable } from './composables.ts';
import { rewriteStoreFactory } from './external-store.ts';
import { effectRenderChecks } from './render-checks.ts';
import { isListedExport } from './sfc-imports.ts';
import { declaredName } from './statement-forms.ts';
import type { IFileRun } from './statement-forms.ts';

type IFactorySource = Pick<ITsxComponentInput, 'file' | 'readFile' | 'tagOf'>;
type ILedgerRun = Pick<IFileRun, 'file' | 'components' | 'entries'>;

const LEDGER_LABEL_LENGTH = 60;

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

// Keep decorated exports apart so static assignment handling stays readable
function attachDefaultStatic(
  body: Statement[],
  owner: string,
  key: string,
  target: string,
): void {
  for (const node of body) {
    if (!t.isExportDefaultDeclaration(node)) continue;
    const value = node.declaration;
    if (!t.isCallExpression(value)) continue;
    const index = value.arguments.findIndex(arg =>
      t.isIdentifier(arg, { name: owner }),
    );
    if (index < 0) continue;
    value.arguments[index] = t.callExpression(
      t.memberExpression(t.identifier('Object'), t.identifier('assign')),
      [
        t.identifier(owner),
        t.objectExpression([
          t.objectProperty(t.identifier(key), t.identifier(target)),
        ]),
      ],
    );
  }
}

// `Bar.reset = reset` hangs a function on a component, which a file of its own cannot carry
export function dropComponentStatic(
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
  let targetName: string;
  if (t.isIdentifier(right)) {
    targetName = right.name;
  } else {
    // Hoist `MapMarker.Animated = Animated.createAnimatedComponent(MapMarker)` as an exported
    // constant at the same spot in module evaluation
    const base = `${owner}${left.property.name}`;
    let name = base;
    while (statement.scope.hasBinding(name)) name += '_';
    statement.insertBefore(
      t.variableDeclaration('const', [
        t.variableDeclarator(t.identifier(name), right),
      ]),
    );
    statement.scope.crawl();
    targetName = name;
  }
  exportByName(statement, targetName, run);
  const { body } = run.program.node;
  attachDefaultStatic(body, owner, left.property.name, targetName);
  if (
    component.isDefault ||
    body.some(
      node =>
        t.isExportDefaultDeclaration(node) &&
        t.isIdentifier(node.declaration, { name: owner }),
    )
  )
    (run.defaultStatics ??= new Set()).add(targetName);
  const member = `${owner}.${left.property.name}`;
  statement.remove();
  return [`${member} is the export ${targetName}`];
}

export function isHeadlessComponentFactory(
  declaration: NodePath<Statement>,
  react: IReactBindings,
): declaration is NodePath<import('@babel/types').FunctionDeclaration> {
  if (!declaration.isFunctionDeclaration()) return false;
  const last = declaration.get('body').get('body').at(-1);
  if (!last?.isReturnStatement()) return false;
  const argument = last.get('argument');
  if (!argument.isExpression()) return false;
  const target = assignedComponent(argument, declaration);
  if (!target.isCallExpression() || !isWrapperCall(target.node, react))
    return false;
  const inner = unwrapComponent(target, react);
  if (inner === null) return false;
  const innerBody = inner.get('body');
  const innerLast = innerBody.isBlockStatement()
    ? innerBody.node.body.at(-1)
    : null;
  return Boolean(
    innerLast &&
    t.isReturnStatement(innerLast) &&
    t.isNullLiteral(innerLast.argument),
  );
}

function asFunctionDeclaration(
  declaration: NodePath<Statement>,
): NodePath<FunctionDeclaration> | null {
  if (declaration.isFunctionDeclaration()) return declaration;
  if (!declaration.isVariableDeclaration()) return null;
  const [declarator, ...rest] = declaration.node.declarations;
  if (rest.length > 0 || !t.isIdentifier(declarator?.id)) return null;
  const { init } = declarator;
  if (!isFunctionValue(init)) return null;
  const body = t.isBlockStatement(init.body)
    ? init.body
    : t.blockStatement([t.returnStatement(init.body)]);
  const fn = t.functionDeclaration(
    t.identifier(declarator.id.name),
    init.params,
    body,
  );
  fn.async = init.async;
  fn.returnType = init.returnType;
  fn.typeParameters = init.typeParameters;
  declaration.scope.removeBinding(declarator.id.name);
  const [replaced] = declaration.replaceWith(fn);
  return replaced.isFunctionDeclaration() ? replaced : null;
}

// A hook, a factory, or markup no rule takes: kept apart so `portStatement` reads as its steps
export function portByShape(
  declaration: NodePath<Statement>,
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
  if (!holdsJsx) {
    if (isHeadlessComponentFactory(declaration, react))
      return run.portFactory(declaration, rules, factorySource);
    if (declaration.isFunctionDeclaration())
      rewriteStoreFactory(declaration, rules);
    return [];
  }
  const fn = asFunctionDeclaration(declaration);
  if (fn !== null) return run.portFactory(fn, rules, factorySource);
  return refuse('JSX outside a component or a component factory: no rule');
}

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
): void {
  const name = declaredName(statement.node);
  try {
    const notes = work();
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
