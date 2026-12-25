import type { NodePath } from '@babel/traverse';
import type { Expression, Function as IFunction } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import type { IReactBindings } from '../react-shapes.ts';
import { inlineMarkupLocals } from './markup-locals.ts';

function slotProps(value: Expression, name: string) {
  if (!t.isConditionalExpression(value)) return null;
  const { test, consequent, alternate } = value;
  if (!t.isBinaryExpression(test, { operator: '===' })) return null;
  if (!t.isUnaryExpression(test.left, { operator: 'typeof' })) return null;
  if (!t.isIdentifier(test.left.argument, { name })) return null;
  if (!t.isStringLiteral(test.right, { value: 'function' })) return null;
  if (!t.isIdentifier(alternate, { name }) || !t.isCallExpression(consequent))
    return null;
  if (!t.isIdentifier(consequent.callee, { name })) return null;
  const [props] = consequent.arguments;
  return consequent.arguments.length === 1 && t.isObjectExpression(props)
    ? props
    : null;
}

export function lowerScopedChildren(
  fn: NodePath<IFunction>,
  name: string,
  react: IReactBindings,
  isTsx: boolean,
): void {
  inlineMarkupLocals(fn, react, value => {
    const props = slotProps(value, name);
    if (!props || !fn.scope.isPure(props)) return null;
    return isTsx
      ? t.optionalCallExpression(
          t.memberExpression(t.identifier('slots'), t.identifier('default')),
          [props],
          true,
        )
      : t.jsxElement(
          t.jsxOpeningElement(
            t.jsxIdentifier('slot'),
            [t.jsxSpreadAttribute(props)],
            true,
          ),
          null,
          [],
          true,
        );
  });
  fn.scope.crawl();
}
