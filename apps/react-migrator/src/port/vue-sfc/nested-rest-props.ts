import type { Identifier, Statement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

// A generic rest is a props subtype after runtime deletion, unlike Omit<P, K> which is not a P
export function genericRestStatements(
  step: Statement,
  props: Identifier,
): Statement[] | null {
  if (!t.isVariableDeclaration(step, { kind: 'const' })) return null;
  const [declaration] = step.declarations;
  if (
    !declaration ||
    !t.isObjectPattern(declaration.id) ||
    !t.isIdentifier(declaration.init, { name: props.name })
  )
    return null;
  const { properties } = declaration.id;
  const rest = properties.at(-1);
  if (!t.isRestElement(rest) || !t.isIdentifier(rest.argument)) return null;
  const restName = rest.argument.name;
  const named = properties.slice(0, -1);
  const keys = named.flatMap(each =>
    t.isObjectProperty(each) && !each.computed && t.isIdentifier(each.key)
      ? [each.key.name]
      : [],
  );
  if (keys.length !== named.length) return null;
  const copy = t.variableDeclaration('const', [
    t.variableDeclarator(
      t.identifier(restName),
      t.callExpression(
        t.memberExpression(t.identifier('Object'), t.identifier('assign')),
        [t.objectExpression([]), t.identifier(props.name)],
      ),
    ),
  ]);
  const removals = keys.map(key =>
    t.expressionStatement(
      t.callExpression(
        t.memberExpression(
          t.identifier('Reflect'),
          t.identifier('deleteProperty'),
        ),
        [t.identifier(restName), t.stringLiteral(key)],
      ),
    ),
  );
  const selected = t.variableDeclaration('const', [
    t.variableDeclarator(t.objectPattern(named), t.identifier(props.name)),
  ]);
  return [selected, copy, ...removals];
}
