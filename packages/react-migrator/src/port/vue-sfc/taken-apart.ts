// A hook result taken apart by name is one value, and each name has its place in it
import type {
  ArrayPattern,
  ArrowFunctionExpression,
  Expression,
  Identifier,
  NumericLiteral,
  ObjectPattern,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';

export type IMember = { local: string; key: Identifier | NumericLiteral };

export function hookMembers(
  pattern: ArrayPattern | ObjectPattern,
  hook: string,
): IMember[] {
  const nested = () => refuse(`${hook} result with a rest or nested name`);
  const taken = t.isArrayPattern(pattern)
    ? pattern.elements.map((value, at) => ({
        value,
        key: t.numericLiteral(at),
      }))
    : pattern.properties.map(each =>
        t.isObjectProperty(each) && !each.computed && t.isIdentifier(each.key)
          ? { value: each.value, key: each.key }
          : nested(),
      );
  return taken.flatMap(({ value, key }) => {
    if (value === null) return [];
    return t.isIdentifier(value) ? [{ local: value.name, key }] : nested();
  });
}

// The pattern moves inside the memo, where it types an array literal as a tuple just as in React
export function memoParts(
  pattern: ArrayPattern | ObjectPattern,
  factory: Expression,
): { getter: ArrowFunctionExpression; members: IMember[] } {
  const names = Object.keys(t.getBindingIdentifiers(pattern));
  const taken = t.variableDeclarator(pattern, t.callExpression(factory, []));
  const named = names.map(name =>
    t.objectProperty(t.identifier(name), t.identifier(name)),
  );
  const body = t.blockStatement([
    t.variableDeclaration('const', [taken]),
    t.returnStatement(t.objectExpression(named)),
  ]);
  return {
    getter: t.arrowFunctionExpression([], body),
    members: names.map(local => ({ local, key: t.identifier(local) })),
  };
}
