// `let` locals filled by the `if` steps below them fold into one memo value
import type { Binding, NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  Node,
  Statement,
} from '@babel/types';
import { babelTypes as t, someNode } from '../../source-graph.ts';
import { shorthandProperty } from '../codegen.ts';
import { REACT_API, containsJsx } from '../react-shapes.ts';
import { rootIdentifier } from './body-derived-fold.ts';

const LET_KIND = 'let' as const;

function groupAt(statements: NodePath<Statement>[], start: number) {
  const declPaths: NodePath<Statement>[] = [];
  const names: string[] = [];
  const inits: Expression[] = [];
  let cursor = start;
  while (cursor < statements.length) {
    const statement = statements[cursor];
    if (!statement.isVariableDeclaration({ kind: LET_KIND })) break;
    const [decl, ...others] = statement.node.declarations;
    if (!decl || others.length > 0) break;
    if (!t.isIdentifier(decl.id)) break;
    declPaths.push(statement);
    names.push(decl.id.name);
    if (decl.init) inits.push(decl.init);
    cursor += 1;
  }
  if (declPaths.length === 0) return null;
  const stepPaths: NodePath<Statement>[] = [];
  while (cursor + stepPaths.length < statements.length) {
    const next = statements[cursor + stepPaths.length];
    if (!next.isIfStatement()) break;
    stepPaths.push(next);
  }
  return { declPaths, stepPaths, names, inits };
}

function writtenRootName(node: Node): string | null {
  if (t.isAssignmentExpression(node))
    return rootIdentifier(node.left)?.name ?? null;
  if (t.isUpdateExpression(node))
    return rootIdentifier(node.argument)?.name ?? null;
  return null;
}

function areStepsOfGroup(
  stepPaths: NodePath<Statement>[],
  names: ReadonlySet<string>,
  writes: NodePath[],
): boolean {
  if (stepPaths.length === 0) return false;
  for (const step of stepPaths) {
    const fillsOne = someNode(step.node, node => {
      const target = writtenRootName(node);
      return target !== null && names.has(target);
    });
    const hasForeignWrite = someNode(step.node, node => {
      const target = writtenRootName(node);
      return target !== null && !names.has(target);
    });
    if (!fillsOne || hasForeignWrite) return false;
  }
  return writes.every(write =>
    stepPaths.some(step => write.find(path => path === step)),
  );
}

function initialisesFromProp(
  init: Node,
  scope: NodePath['scope'],
  params: ReadonlySet<Binding>,
): boolean {
  let isRead = false;
  t.traverseFast(init, node => {
    if (!t.isIdentifier(node)) return;
    const binding = scope.getBinding(node.name);
    if (binding && params.has(binding)) isRead = true;
  });
  return isRead || someNode(init, node => t.matchesPattern(node, 'this.props'));
}

function foldGroup(
  declPaths: NodePath<Statement>[],
  stepPaths: NodePath<Statement>[],
  names: string[],
  react: Map<string, string>,
): void {
  const [first] = names;
  const isOne = names.length === 1;
  const returned = isOne
    ? t.returnStatement(t.identifier(first))
    : t.returnStatement(t.objectExpression(names.map(shorthandProperty)));
  const inner = [
    ...declPaths.map(path => path.node),
    ...stepPaths.map(path => path.node),
  ];
  const getter = t.arrowFunctionExpression(
    [],
    t.blockStatement([...inner, returned]),
  );
  const memo = t.callExpression(t.identifier(REACT_API.useMemo), [getter]);
  const id = isOne
    ? t.identifier(first)
    : t.objectPattern(names.map(shorthandProperty));
  stepPaths.forEach(path => path.remove());
  declPaths.slice(1).forEach(path => path.remove());
  declPaths[0].replaceWith(
    t.variableDeclaration('const', [t.variableDeclarator(id, memo)]),
  );
  react.set(REACT_API.useMemo, REACT_API.useMemo);
}

export function foldSteppedLets(
  body: NodePath<BlockStatement>,
  react: Map<string, string>,
  params: ReadonlySet<Binding>,
): void {
  const statements = body.get('body');
  for (let index = 0; index < statements.length; index += 1) {
    const group = groupAt(statements, index);
    if (group === null) continue;
    const { declPaths, stepPaths, names, inits } = group;
    const writes = names.flatMap(
      name => body.scope.getBinding(name)?.constantViolations ?? [],
    );
    if (!areStepsOfGroup(stepPaths, new Set(names), writes)) continue;
    if (names.length > 1) {
      const nodes = [...declPaths, ...stepPaths].map(path => path.node);
      const isJsxFree = !nodes.some(node => containsJsx(node));
      const canGroup =
        isJsxFree &&
        inits.some(init => initialisesFromProp(init, body.scope, params));
      if (!canGroup) continue;
    }
    foldGroup(declPaths, stepPaths, names, react);
    index += declPaths.length + stepPaths.length - 1;
  }
}
