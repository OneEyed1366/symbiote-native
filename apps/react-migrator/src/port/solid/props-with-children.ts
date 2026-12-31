// Replace React's PropsWithChildren<P> so children stays Solid JSX.Element
import type { ArrowFunctionExpression, TSType } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { optionalPropType } from '../codegen.ts';
import { CHILDREN } from '../factory-children-helpers.ts';
import { SOLID_API } from './reactivity.ts';
import type { ISolidApi } from './reactivity.ts';

const PROPS_WITH_CHILDREN = 'PropsWithChildren';

function lowerType(type: TSType, apis: Set<ISolidApi>): TSType {
  if (t.isTSTypeReference(type)) {
    const { typeName } = type;
    const isPropsWithChildren =
      t.isIdentifier(typeName, { name: PROPS_WITH_CHILDREN }) ||
      (t.isTSQualifiedName(typeName) &&
        t.isIdentifier(typeName.right, { name: PROPS_WITH_CHILDREN }));
    if (isPropsWithChildren) {
      const [first] = type.typeParameters?.params ?? [];
      apis.add(SOLID_API.jsx);
      const children = optionalPropType(
        CHILDREN,
        t.tsTypeReference(
          t.tsQualifiedName(
            t.identifier(SOLID_API.jsx),
            t.identifier('Element'),
          ),
        ),
      );
      return first === undefined
        ? children
        : t.tsIntersectionType([lowerType(first, apis), children]);
    }
  }
  if (t.isTSIntersectionType(type)) {
    return t.tsIntersectionType(
      type.types.map(member => lowerType(member, apis)),
    );
  }
  if (t.isTSUnionType(type)) {
    return t.tsUnionType(type.types.map(member => lowerType(member, apis)));
  }
  if (t.isTSParenthesizedType(type)) {
    return t.tsParenthesizedType(lowerType(type.typeAnnotation, apis));
  }
  return type;
}

export function lowerPropsWithChildren(
  component: ArrowFunctionExpression,
  apis: Set<ISolidApi>,
): void {
  const [first] = component.params;
  if (!t.isIdentifier(first) || !t.isTSTypeAnnotation(first.typeAnnotation))
    return;
  const lowered = lowerType(first.typeAnnotation.typeAnnotation, apis);
  if (lowered !== first.typeAnnotation.typeAnnotation) {
    first.typeAnnotation = t.tsTypeAnnotation(lowered);
  }
}
