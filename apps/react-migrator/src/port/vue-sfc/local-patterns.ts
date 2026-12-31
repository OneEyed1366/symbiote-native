// Destructured const pattern resolution and pruning for inlined reactive hook arguments
import type { Scope } from '@babel/traverse';
import type {
  Expression,
  Identifier,
  LVal,
  Node,
  ObjectPattern,
  ObjectProperty,
  PatternLike,
  RestElement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

// Only pure reads and reactive signal getters can be duplicated safely into a getter
export function isSimpleSource(
  node: Expression,
  isReactiveGetter: (callee: Identifier) => boolean,
): boolean {
  if (t.isIdentifier(node)) return true;
  if (
    t.isCallExpression(node) &&
    node.arguments.length === 0 &&
    t.isIdentifier(node.callee)
  ) {
    return isReactiveGetter(node.callee);
  }
  if (
    t.isTSAsExpression(node) ||
    t.isTSNonNullExpression(node) ||
    t.isTSSatisfiesExpression(node)
  ) {
    return isSimpleSource(node.expression, isReactiveGetter);
  }
  return (
    t.isMemberExpression(node) &&
    t.isExpression(node.object) &&
    isSimpleSource(node.object, isReactiveGetter) &&
    (!node.computed ||
      t.isLiteral(node.property) ||
      t.isIdentifier(node.property))
  );
}

function propertyMember(
  base: Expression,
  { key, computed }: ObjectProperty,
): Expression | null {
  if (computed) {
    return t.isExpression(key)
      ? t.memberExpression(t.cloneNode(base), t.cloneNode(key), true)
      : null;
  }
  if (t.isIdentifier(key)) {
    return t.memberExpression(t.cloneNode(base), t.cloneNode(key), false);
  }
  if (t.isStringLiteral(key) || t.isNumericLiteral(key)) {
    return t.memberExpression(t.cloneNode(base), t.cloneNode(key), true);
  }
  return null;
}

// Bind once so signal/accessor reads narrow across the undefined check without re-invoking
function defaultedValue(
  base: Expression,
  fallback: Expression,
  scope: Scope,
): Expression {
  const value = scope.generateUidIdentifier('value');
  return t.callExpression(
    t.arrowFunctionExpression(
      [],
      t.blockStatement([
        t.variableDeclaration('const', [t.variableDeclarator(value, base)]),
        t.returnStatement(
          t.conditionalExpression(
            t.binaryExpression(
              '===',
              t.identifier(value.name),
              t.identifier('undefined'),
            ),
            t.cloneNode(fallback),
            t.identifier(value.name),
          ),
        ),
      ]),
    ),
    [],
  );
}

function resolveArrayPattern(
  elements: ReadonlyArray<PatternLike | null>,
  base: Expression,
  name: string,
  scope: Scope,
): Expression | null {
  for (let index = 0; index < elements.length; index += 1) {
    const element = elements[index];
    if (!element || t.isRestElement(element) || !t.isLVal(element)) continue;
    const member = t.memberExpression(
      t.cloneNode(base),
      t.numericLiteral(index),
      true,
    );
    const resolved = resolvePattern(element, member, name, scope);
    if (resolved) return resolved;
  }
  return null;
}

function resolveObjectPattern(
  properties: ReadonlyArray<ObjectProperty | RestElement>,
  base: Expression,
  name: string,
  scope: Scope,
): Expression | null {
  for (const property of properties) {
    if (t.isRestElement(property) || !t.isLVal(property.value)) continue;
    const member = propertyMember(base, property);
    if (!member) continue;
    const resolved = resolvePattern(property.value, member, name, scope);
    if (resolved) return resolved;
  }
  return null;
}

export function resolvePattern(
  pattern: LVal,
  base: Expression,
  name: string,
  scope: Scope,
): Expression | null {
  if (t.isIdentifier(pattern)) return pattern.name === name ? base : null;
  if (t.isAssignmentPattern(pattern)) {
    const defaulted = defaultedValue(base, pattern.right, scope);
    return resolvePattern(pattern.left, defaulted, name, scope);
  }
  if (t.isArrayPattern(pattern)) {
    return resolveArrayPattern(pattern.elements, base, name, scope);
  }
  if (t.isObjectPattern(pattern)) {
    return resolveObjectPattern(pattern.properties, base, name, scope);
  }
  return null;
}

export function isPatternUnused(node: Node, scope: Scope): boolean {
  return Object.keys(t.getBindingIdentifiers(node)).every(
    name => scope.getBinding(name)?.referenced === false,
  );
}

// Drop only unused destructured properties so still-referenced siblings stay intact
export function pruneObjectPattern(
  pattern: ObjectPattern,
  scope: Scope,
): boolean {
  if (pattern.properties.some(prop => t.isRestElement(prop))) return false;
  let pruned = false;
  pattern.properties = pattern.properties.filter(prop => {
    if (t.isRestElement(prop)) return true;
    if (isPatternUnused(prop.value, scope)) {
      pruned = true;
      return false;
    }
    const nested = t.isAssignmentPattern(prop.value)
      ? prop.value.left
      : prop.value;
    if (t.isObjectPattern(nested) && pruneObjectPattern(nested, scope)) {
      pruned = true;
    }
    return true;
  });
  return pruned;
}
