// Split destructured reads and fold pure local `{}` accumulators into memos
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  Function as IFunction,
  Identifier,
  Node,
  ObjectPattern,
  Statement,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t, someNode } from '../../source-graph.ts';
import { attrsType } from '../codegen.ts';
import { REACT_API } from '../react-shapes.ts';
import { foldChildPartitions, isStepLocal } from './body-derived-branches.ts';

type IField = { key: Identifier; value: Identifier };
type IHookOf = (
  init: Node | null | undefined,
  react: ReadonlyMap<string, string>,
) => string | null;
type IFoldContext = {
  names: ReadonlySet<string>;
  react: ReadonlyMap<string, string>;
  hookOf: IHookOf;
  growingCalls: ReadonlySet<string>;
};
type IAccumulatorFold = {
  decls: NodePath<Statement>[];
  names: string[];
  steps: NodePath<Statement>[];
  body: NodePath<BlockStatement>;
  react: Map<string, string>;
};

const NODE_KEY = {
  object: 'object',
  left: 'left',
  argument: 'argument',
  callee: 'callee',
  init: 'init',
} as const;

export function rootIdentifier(node: Node): Identifier | null {
  let root = node;
  while (t.isMemberExpression(root)) root = root.object;
  return t.isIdentifier(root) ? root : null;
}

function extractPatternFields(
  id: ObjectPattern,
): { fields: IField[]; rest: Identifier | null } | null {
  const fields: IField[] = [];
  let rest: Identifier | null = null;
  for (const property of id.properties) {
    if (t.isRestElement(property)) {
      if (!t.isIdentifier(property.argument)) return null;
      rest = property.argument;
      continue;
    }
    if (!t.isObjectProperty(property) || property.computed) return null;
    if (!t.isIdentifier(property.key) || !t.isIdentifier(property.value))
      return null;
    fields.push({ key: property.key, value: property.value });
  }
  return { fields, rest };
}

function restRead(
  fields: IField[],
  rest: Identifier,
  init: Expression,
  own: NodePath['scope'],
): VariableDeclarator {
  const pattern = t.objectPattern([
    ...fields.map(({ key }) =>
      t.objectProperty(t.cloneNode(key), own.generateUidIdentifier(key.name)),
    ),
    t.restElement(t.cloneNode(rest)),
  ]);
  const body = t.blockStatement([
    t.variableDeclaration('const', [
      t.variableDeclarator(pattern, t.cloneNode(init)),
    ]),
    t.returnStatement(t.cloneNode(rest)),
  ]);
  return t.variableDeclarator(
    rest,
    t.callExpression(t.arrowFunctionExpression([], body), []),
  );
}

// `const { a, b: c, ...rest } = x` as one read per referenced binding, null for other shapes
function fieldReads(
  { id, init }: VariableDeclarator,
  own: NodePath['scope'],
): VariableDeclarator[] | null {
  if (!t.isObjectPattern(id) || !init) return null;
  const extracted = extractPatternFields(id);
  if (!extracted) return null;
  const { fields, rest } = extracted;
  const root = rootIdentifier(init);
  const isOwnRoot = root !== null && own.getBinding(root.name)?.scope === own;
  if (!isOwnRoot) {
    const isConstant = fields.every(
      ({ value }) => own.getBinding(value.name)?.constant,
    );
    const isPure = !someNode(
      init,
      node =>
        t.isCallExpression(node) ||
        t.isNewExpression(node) ||
        t.isAssignmentExpression(node) ||
        t.isUpdateExpression(node),
    );
    if (rest || !isConstant || !isPure) return null;
  }
  const kept = rest
    ? fields.filter(({ value }) => own.getBinding(value.name)?.referenced)
    : fields;
  const reads = kept.map(({ key, value }) =>
    t.variableDeclarator(
      value,
      t.memberExpression(t.cloneNode(init), t.cloneNode(key)),
    ),
  );
  if (rest && own.getBinding(rest.name)?.referenced !== false) {
    reads.push(restRead(fields, rest, init, own));
  }
  return reads;
}

function outerKeyName(property: ObjectPattern['properties'][number]) {
  if (!t.isObjectProperty(property) || property.computed) return null;
  if (t.isIdentifier(property.key)) return property.key.name;
  return t.isStringLiteral(property.key) ? property.key.value : null;
}

function soleRestDeclarator(
  fn: NodePath<IFunction>,
  restName: string,
): NodePath<VariableDeclarator> | null {
  const binding = fn.scope.getBinding(restName);
  if (!binding || binding.constantViolations.length > 0) return null;
  if (binding.referencePaths.length !== 1) return null;
  const [only] = binding.referencePaths;
  const declarator = only.parentPath;
  if (!declarator?.isVariableDeclarator() || only.key !== NODE_KEY.init)
    return null;
  const declaration = declarator.parentPath;
  if (!declaration?.isVariableDeclaration({ kind: 'const' })) return null;
  if (declaration.parentPath?.node !== fn.node.body) return null;
  return declarator;
}

function hasKeyOverlap(
  outer: ObjectPattern['properties'],
  inner: ObjectPattern['properties'],
): boolean {
  const taken = new Set<string>();
  for (const prop of outer) {
    const key = outerKeyName(prop);
    if (key === null) return true;
    taken.add(key);
  }
  return inner.some(prop => {
    if (t.isRestElement(prop)) return false;
    const key = outerKeyName(prop);
    return key === null || taken.has(key);
  });
}

// Merge `const { b, ...more } = rest` into `({ a, ...rest })` so stripped keys stay declared props
export function mergeChainedRest(fn: NodePath<IFunction>): void {
  const [param] = fn.node.params;
  if (!t.isObjectPattern(param) || !t.isBlockStatement(fn.node.body)) return;
  const last = param.properties.at(-1);
  if (!t.isRestElement(last) || !t.isIdentifier(last.argument)) return;
  const declarator = soleRestDeclarator(fn, last.argument.name);
  if (!declarator) return;
  const { id } = declarator.node;
  if (!t.isObjectPattern(id) || !extractPatternFields(id)) return;
  if (hasKeyOverlap(param.properties.slice(0, -1), id.properties)) return;
  param.properties.splice(-1, 1, ...id.properties);
  declarator.remove();
}

export function splitFieldReads(
  block: BlockStatement,
  own: NodePath['scope'],
): void {
  block.body = block.body.flatMap(statement => {
    if (!t.isVariableDeclaration(statement, { kind: 'const' }))
      return statement;
    const apart = statement.declarations.flatMap(
      each => fieldReads(each, own) ?? each,
    );
    return apart.map(each => t.variableDeclaration('const', [each]));
  });
}

const FILL_STEP_TYPES: ReadonlySet<Statement['type']> = new Set([
  'ForOfStatement',
  'ForInStatement',
  'ForStatement',
  'IfStatement',
]);

function isMemberMutated(ref: NodePath, growingCalls: ReadonlySet<string>) {
  let current: NodePath | null = ref;
  while (
    current?.parentPath?.isMemberExpression() &&
    current.key === NODE_KEY.object
  ) {
    current = current.parentPath;
  }
  const parent = current?.parentPath;
  if (!parent) return false;
  if (parent.isAssignmentExpression() && current.key === NODE_KEY.left)
    return true;
  if (parent.isUpdateExpression() && current.key === NODE_KEY.argument)
    return true;
  if (!parent.isCallExpression() || current.key !== NODE_KEY.callee)
    return false;
  if (!current.isMemberExpression()) return false;
  const { property } = current.node;
  return t.isIdentifier(property) && growingCalls.has(property.name);
}

function isPureFillStep(
  step: NodePath<Statement>,
  context: IFoldContext,
): boolean {
  if (!FILL_STEP_TYPES.has(step.node.type)) return false;
  let pure = true;
  let wrote = false;
  const reject = () => {
    pure = false;
  };
  step.traverse({
    Function: path => path.skip(),
    JSXElement: reject,
    JSXFragment: reject,
    ReturnStatement: reject,
    ThrowStatement: reject,
    YieldExpression: reject,
    AwaitExpression: reject,
    AssignmentExpression(path) {
      const { left } = path.node;
      if (t.isIdentifier(left) && isStepLocal(path, left.name, step)) return;
      const root = t.isMemberExpression(left) ? rootIdentifier(left) : null;
      if (root && context.names.has(root.name)) {
        wrote = true;
        return;
      }
      pure = false;
    },
    UpdateExpression(path) {
      const { argument } = path.node;
      if (!t.isIdentifier(argument) || !isStepLocal(path, argument.name, step))
        pure = false;
    },
    CallExpression(path) {
      if (context.hookOf(path.node, context.react) !== null) {
        pure = false;
        return;
      }
      const { callee } = path.node;
      if (
        t.isMemberExpression(callee) &&
        t.isIdentifier(callee.property) &&
        context.growingCalls.has(callee.property.name)
      ) {
        pure = false;
      }
    },
  });
  return pure && wrote;
}

function hasOutsideMutation(
  body: NodePath<BlockStatement>,
  name: string,
  steps: NodePath<Statement>[],
  growingCalls: ReadonlySet<string>,
): boolean {
  const binding = body.scope.getBinding(name);
  if (!binding) return true;
  return binding.referencePaths.some(
    ref =>
      !steps.some(step => ref.find(path => path === step)) &&
      isMemberMutated(ref, growingCalls),
  );
}

function memoOf(statements: Statement[]) {
  return t.callExpression(t.identifier(REACT_API.useMemo), [
    t.arrowFunctionExpression([], t.blockStatement(statements)),
  ]);
}

function typedAccumulatorNode(decl: Statement): Statement {
  if (!t.isVariableDeclaration(decl)) return decl;
  const [first] = decl.declarations;
  if (!first || !t.isIdentifier(first.id) || first.id.typeAnnotation)
    return decl;
  first.id.typeAnnotation = t.tsTypeAnnotation(attrsType());
  return decl;
}

function replaceGroupAccumulators(
  { decls, names, steps, body }: IAccumulatorFold,
  stepNodes: Statement[],
): void {
  const group = body.scope.generateUidIdentifier('accum');
  const result = t.objectExpression(
    names.map(name => t.objectProperty(t.identifier(name), t.identifier(name))),
  );
  const memo = memoOf([
    ...decls.map(decl => typedAccumulatorNode(decl.node)),
    ...stepNodes,
    t.returnStatement(result),
  ]);
  const replacements = [
    t.variableDeclaration('const', [t.variableDeclarator(group, memo)]),
    ...names.map(name =>
      t.variableDeclaration('const', [
        t.variableDeclarator(
          t.identifier(name),
          t.memberExpression(t.cloneNode(group), t.identifier(name)),
        ),
      ]),
    ),
  ];
  steps.forEach(step => step.remove());
  decls.slice(1).forEach(decl => decl.remove());
  decls[0].replaceWithMultiple(replacements);
}

function replaceAccumulators(fold: IAccumulatorFold): void {
  const { decls, names, steps, react } = fold;
  react.set(REACT_API.useMemo, REACT_API.useMemo);
  const stepNodes = steps.map(step => step.node);
  if (names.length === 1) {
    const [name] = names;
    const memo = memoOf([
      typedAccumulatorNode(decls[0].node),
      ...stepNodes,
      t.returnStatement(t.identifier(name)),
    ]);
    steps.forEach(step => step.remove());
    decls[0].replaceWith(
      t.variableDeclaration('const', [
        t.variableDeclarator(t.identifier(name), memo),
      ]),
    );
    return;
  }
  replaceGroupAccumulators(fold, stepNodes);
}

function collectEmptyObjects(
  statements: NodePath<Statement>[],
  start: number,
): { decls: NodePath<Statement>[]; names: string[] } {
  const decls: NodePath<Statement>[] = [];
  const names: string[] = [];
  for (let i = start; i < statements.length; i += 1) {
    const statement = statements[i];
    if (!statement.isVariableDeclaration({ kind: 'const' })) break;
    const [first, ...others] = statement.node.declarations;
    if (!first || others.length > 0 || !t.isIdentifier(first.id)) break;
    if (!t.isObjectExpression(first.init) || first.init.properties.length > 0)
      break;
    decls.push(statement);
    names.push(first.id.name);
  }
  return { decls, names };
}

function collectFillSteps(
  statements: NodePath<Statement>[],
  start: number,
  context: IFoldContext,
): NodePath<Statement>[] {
  const steps: NodePath<Statement>[] = [];
  for (const next of statements.slice(start)) {
    if (!isPureFillStep(next, context)) break;
    steps.push(next);
  }
  return steps;
}

type IFoldOptions = {
  react: Map<string, string>;
  hookOf: IHookOf;
  growingCalls: ReadonlySet<string>;
  hasJsxExpressions?: boolean;
};

// `const a = {}; const b = {}; for (...) { a[k] = v; b[k] = v; }` becomes one memo
export function foldAccumulatedObjects(
  body: NodePath<BlockStatement>,
  { react, hookOf, growingCalls, hasJsxExpressions = false }: IFoldOptions,
): void {
  foldChildPartitions(body, react, hasJsxExpressions);
  const statements = body.get('body');
  for (let index = 0; index < statements.length;) {
    const { decls, names } = collectEmptyObjects(statements, index);
    if (decls.length === 0) {
      index += 1;
      continue;
    }
    const context: IFoldContext = {
      names: new Set(names),
      react,
      hookOf,
      growingCalls,
    };
    const steps = collectFillSteps(statements, index + decls.length, context);
    const hasOutsideWrite = names.some(name =>
      hasOutsideMutation(body, name, steps, growingCalls),
    );
    if (steps.length === 0 || hasOutsideWrite) {
      index += decls.length;
      continue;
    }
    replaceAccumulators({ decls, names, steps, body, react });
    index += decls.length + steps.length;
  }
}
