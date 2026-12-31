import type { NodePath, Scope } from '@babel/traverse';
import type {
  AssignmentPattern,
  Expression,
  FunctionDeclaration,
  Node,
  ObjectPattern,
  RestElement,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { constDeclaration, replaceReads } from './hooks.ts';
import type { IHookRules, IReactivity } from './hooks.ts';
import { snapshotElementReads } from './element-reads.ts';
import { reactiveParamsOf, reactiveRestOf } from './reactive-arguments.ts';

const plainMember = (node: Node): string =>
  t.isIdentifier(node)
    ? node.name
    : refuse('hook parameter with a nested or defaulted name');

function memberRead(
  scope: Scope,
  member: Expression,
  fallback: Expression | null,
): Expression {
  if (fallback === null) return member;
  const tmp = scope.generateUidIdentifier('value');
  return t.callExpression(
    t.arrowFunctionExpression(
      [],
      t.blockStatement([
        constDeclaration(tmp.name, member),
        t.returnStatement(
          t.conditionalExpression(
            t.binaryExpression(
              '===',
              t.identifier(tmp.name),
              t.unaryExpression('void', t.numericLiteral(0)),
            ),
            t.cloneNode(fallback, true),
            t.identifier(tmp.name),
          ),
        ),
      ]),
    ),
    [],
  );
}

function objectRestRead(
  scope: Scope,
  source: Expression,
  extractedKeys: string[],
  restName: string,
): Expression {
  const rest = scope.generateUidIdentifier(restName);
  const pattern = t.objectPattern([
    ...extractedKeys.map(key =>
      t.objectProperty(t.identifier(key), scope.generateUidIdentifier(key)),
    ),
    t.restElement(t.identifier(rest.name)),
  ]);
  return t.callExpression(
    t.arrowFunctionExpression(
      [],
      t.blockStatement([
        t.variableDeclaration('const', [t.variableDeclarator(pattern, source)]),
        t.returnStatement(t.identifier(rest.name)),
      ]),
    ),
    [],
  );
}

function replaceMemberReads(
  scope: Scope,
  name: string,
  read: () => Expression,
): void {
  snapshotElementReads(scope.getBinding(name), scope, read, () =>
    replaceReads(scope, name, read),
  );
}

// `({ a, b: c, d = 1, ...rest })` reads each member off what that value holds now
function readMembersOverTime(
  fn: NodePath<FunctionDeclaration>,
  param: NodePath<ObjectPattern>,
  rules: IHookRules,
): void {
  const whole = fn.scope.generateUidIdentifier('options');
  whole.typeAnnotation = param.node.typeAnnotation;
  const extractedKeys: string[] = [];
  let restName: string | null = null;
  for (const property of param.node.properties) {
    if (t.isRestElement(property)) {
      if (restName !== null)
        return refuse('hook parameter with a rest is read over time');
      restName = plainMember(property.argument);
      continue;
    }
    if (!t.isObjectProperty(property))
      return refuse('hook parameter with a rest is read over time');
    const key = plainMember(property.key);
    extractedKeys.push(key);
    const { value } = property;
    const isDefaulted = t.isAssignmentPattern(value);
    const fallback = isDefaulted ? value.right : null;
    const read = (): Expression => {
      const source = rules.reactivity.read(t.identifier(whole.name));
      const member = t.memberExpression(source, t.identifier(key));
      return memberRead(fn.scope, member, fallback);
    };
    replaceMemberReads(
      fn.scope,
      plainMember(isDefaulted ? value.left : value),
      read,
    );
  }
  if (restName !== null) {
    const rest = restName;
    replaceMemberReads(fn.scope, rest, () =>
      objectRestRead(
        fn.scope,
        rules.reactivity.read(t.identifier(whole.name)),
        extractedKeys,
        rest,
      ),
    );
  }
  param.replaceWith(whole);
}

const ARRAY_TYPE_NAMES = ['Array', 'ReadonlyArray'] as const;
type IArrayTypeName = (typeof ARRAY_TYPE_NAMES)[number];
const ARRAY_TYPES: ReadonlySet<string> = new Set<IArrayTypeName>(
  ARRAY_TYPE_NAMES,
);

function derivedRestType(type: TSType, reactivity: IReactivity): TSType {
  if (t.isTSArrayType(type))
    return t.tsArrayType(reactivity.derivedType(type.elementType));
  if (
    t.isTSTypeOperator(type) &&
    type.operator === 'readonly' &&
    t.isTSArrayType(type.typeAnnotation)
  ) {
    const inner = t.tsArrayType(
      reactivity.derivedType(type.typeAnnotation.elementType),
    );
    const operator = t.tsTypeOperator(inner);
    operator.operator = 'readonly';
    return operator;
  }
  const isGenericArray =
    t.isTSTypeReference(type) &&
    t.isIdentifier(type.typeName) &&
    ARRAY_TYPES.has(type.typeName.name);
  if (isGenericArray && type.typeParameters?.params.length === 1) {
    return t.tsTypeReference(
      t.cloneNode(type.typeName),
      t.tsTypeParameterInstantiation([
        reactivity.derivedType(type.typeParameters.params[0]),
      ]),
    );
  }
  return t.tsArrayType(
    reactivity.derivedType(t.tsIndexedAccessType(type, t.tsNumberKeyword())),
  );
}

// `(...items: T[])` takes one holder per argument, unwrapped wherever the body reads `items`
function readRestOverTime(
  fn: NodePath<FunctionDeclaration>,
  param: NodePath<RestElement>,
  rules: IHookRules,
  index: number,
): void {
  const { argument, typeAnnotation } = param.node;
  if (!t.isIdentifier(argument))
    return refuse(`hook parameter ${index} is read over time, not a name`);
  if (t.isTSTypeAnnotation(typeAnnotation)) {
    typeAnnotation.typeAnnotation = derivedRestType(
      typeAnnotation.typeAnnotation,
      rules.reactivity,
    );
  }
  const { name } = argument;
  const read = (): Expression => {
    const item = fn.scope.generateUidIdentifier('item');
    return t.callExpression(
      t.memberExpression(t.identifier(name), t.identifier('map')),
      [
        t.arrowFunctionExpression(
          [item],
          rules.reactivity.read(t.identifier(item.name)),
        ),
      ],
    );
  };
  const binding = fn.scope.getBinding(name);
  if (binding === undefined) return;
  const placeholder = fn.scope.generateUidIdentifier(name);
  const forwarded: NodePath[] = [];
  for (const reference of binding.referencePaths) {
    // A spread `...rest` forwarded into another hook's reactive rest stays as holders
    const spread = reference.parentPath;
    if (!spread?.isSpreadElement()) continue;
    const call = spread.parentPath;
    if (!call?.isCallExpression() || !t.isIdentifier(call.node.callee))
      continue;
    const rest = reactiveRestOf(call.node.callee.name);
    if (rest === undefined || call.node.arguments.indexOf(spread.node) < rest)
      continue;
    const [held] = reference.replaceWith(t.identifier(placeholder.name));
    forwarded.push(held);
  }
  if (forwarded.length > 0) fn.scope.crawl();
  snapshotElementReads(fn.scope.getBinding(name), fn.scope, read, () =>
    replaceReads(fn.scope, name, read),
  );
  for (const held of forwarded) held.replaceWith(t.identifier(name));
}

// Resolves the declared name of a local hook binding or relative import
function localHookName(path: NodePath, fallback: string): string | null {
  if (path.isFunctionDeclaration() || path.isVariableDeclarator()) {
    return fallback;
  }
  if (!path.isImportSpecifier()) return null;
  const declaration = path.parent;
  if (
    !t.isImportDeclaration(declaration) ||
    !declaration.source.value.startsWith('.')
  )
    return null;
  const { imported } = path.node;
  return t.isIdentifier(imported) ? imported.name : fallback;
}

// A local ported hook already boxes its reactive parameters in its own signature
function isBoxedHookParam(
  fn: NodePath<FunctionDeclaration>,
  type: TSType,
): boolean {
  if (!t.isTSIndexedAccessType(type)) return false;
  const { objectType, indexType } = type;
  if (
    !t.isTSTypeReference(objectType) ||
    !t.isIdentifier(objectType.typeName, { name: 'Parameters' })
  )
    return false;
  const [target] = objectType.typeParameters?.params ?? [];
  if (!t.isTSTypeQuery(target) || !t.isIdentifier(target.exprName))
    return false;
  if (!t.isTSLiteralType(indexType) || !t.isNumericLiteral(indexType.literal))
    return false;
  const binding = fn.scope.getBinding(target.exprName.name);
  if (!binding) return false;
  const hookName = localHookName(binding.path, target.exprName.name);
  return (
    hookName !== null && reactiveParamsOf(hookName).has(indexType.literal.value)
  );
}

// Kept apart so `readParamsOverTime` stays readable: one branch per parameter shape
function readParamOverTime(
  fn: NodePath<FunctionDeclaration>,
  param: NodePath<FunctionDeclaration['params'][number]>,
  index: number,
  rules: IHookRules,
): void {
  if (param.isRestElement()) {
    readRestOverTime(fn, param, rules, index);
    return;
  }
  if (!param.isIdentifier() && !param.isObjectPattern())
    return refuse(`hook parameter ${index} is read over time, not a name`);
  const { typeAnnotation, optional } = param.node;
  const isBoxed =
    t.isTSTypeAnnotation(typeAnnotation) &&
    isBoxedHookParam(fn, typeAnnotation.typeAnnotation);
  if (t.isTSTypeAnnotation(typeAnnotation) && !isBoxed) {
    const type = typeAnnotation.typeAnnotation;
    typeAnnotation.typeAnnotation = rules.reactivity.derivedType(
      optional ? t.tsUnionType([type, t.tsUndefinedKeyword()]) : type,
    );
  }
  if (param.isObjectPattern()) {
    readMembersOverTime(fn, param, rules);
    return;
  }
  const { name } = param.node;
  const read = (): Expression =>
    optional || isBoxed
      ? readOptional(name, rules.reactivity)
      : rules.reactivity.read(t.identifier(name));
  const binding = fn.scope.getBinding(name);
  snapshotElementReads(binding, fn.scope, read, () =>
    replaceReads(fn.scope, name, read),
  );
}

// A parameter its callers hand over as a getter is read through it wherever the body uses it
export function readParamsOverTime(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  positions: ReadonlySet<number>,
): void {
  if (positions.size === 0) return;
  fn.scope.crawl();
  for (const [index, param] of fn.get('params').entries()) {
    if (!positions.has(index)) continue;
    readParamOverTime(fn, param, index, rules);
  }
}

function readOptional(name: string, reactivity: IReactivity) {
  const read = reactivity.read(t.identifier(name));
  return t.logicalExpression('&&', t.identifier(name), read);
}

// The getter can yield `undefined` again after setup
function withDefault(
  param: NodePath<AssignmentPattern>,
  scope: Scope,
  reactivity: IReactivity,
) {
  const { left, right } = param.node;
  if (!t.isIdentifier(left))
    return refuse('reactive default needs a typed parameter name');
  const annotation = left.typeAnnotation;
  let type = t.isTSTypeAnnotation(annotation)
    ? annotation.typeAnnotation
    : null;
  if (!type && t.isNumericLiteral(right)) type = t.tsNumberKeyword();
  if (!type && t.isStringLiteral(right)) type = t.tsStringKeyword();
  if (!type && t.isBooleanLiteral(right)) type = t.tsBooleanKeyword();
  if (!type) return refuse('reactive default needs an explicit parameter type');
  left.typeAnnotation = t.tsTypeAnnotation(type);
  const binding = t.isIdentifier(right) ? scope.getBinding(right.name) : null;
  const isConstant = binding?.constant && binding.scope !== scope;
  if (!isConstant && !t.isImmutable(right))
    return refuse('reactive default needs a constant or literal');
  const source = scope.generateUidIdentifier(left.name);
  const holder = reactivity.derivedType(
    t.tsUnionType([type, t.tsUndefinedKeyword()]),
  );
  source.typeAnnotation = t.tsTypeAnnotation(
    t.tsUnionType([holder, t.tsUndefinedKeyword()]),
  );
  const argument = readOptional(source.name, reactivity);
  const value = scope.generateUidIdentifier('value');
  const missing = t.unaryExpression('void', t.numericLiteral(0));
  const fallback = t.conditionalExpression(
    t.binaryExpression('===', value, missing),
    right,
    t.identifier(value.name),
  );
  const getter = t.arrowFunctionExpression(
    [],
    t.blockStatement([
      constDeclaration(value.name, argument),
      t.returnStatement(fallback),
    ]),
  );
  getter.returnType = t.tsTypeAnnotation(t.cloneNode(type));
  const declaration = constDeclaration(left.name, reactivity.box(getter));
  const input = t.assignmentPattern(source, t.cloneNode(missing));
  param.replaceWith(left);
  return { input, declaration };
}

export function defaultedParams(
  fn: NodePath<FunctionDeclaration>,
  reactivity: IReactivity,
  positions: ReadonlySet<number>,
) {
  const defaults = [];
  for (const [index, param] of fn.get('params').entries()) {
    if (!positions.has(index) || !param.isAssignmentPattern()) continue;
    defaults.push({ index, ...withDefault(param, fn.scope, reactivity) });
  }
  return defaults;
}
