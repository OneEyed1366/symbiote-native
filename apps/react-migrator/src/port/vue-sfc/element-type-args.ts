// Vue element type-arg refinements and component wrapper prop-type discovery
import type { NodePath } from '@babel/traverse';
import type {
  Function as IFunction,
  TSType,
  TSTypeParameterInstantiation,
  TSTypeReference,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { attrsType } from '../codegen.ts';
import { REACT_API, reactCallName } from '../react-shapes.ts';
import type { IReactBindings } from '../react-shapes.ts';
import { drawnName } from '../react-type-names.ts';
import { retypeElements } from '../react-types.ts';
import type { IReactivity } from './hooks.ts';

const VUE_HOST_ADAPTER = '@symbiote-native/vue';
const ELEMENT_TYPE = 'ReactElement';
const WRAPPER_TYPES = {
  fc: 'FC',
  functionComponent: 'FunctionComponent',
  forwardRefComponent: 'ForwardRefExoticComponent',
} as const;
const COMPONENT_TYPE_SET: ReadonlySet<string> = new Set(
  Object.values(WRAPPER_TYPES),
);

function isPropsRefAccess(path: NodePath<TSTypeReference>): boolean {
  const cast = path.parentPath;
  if (!cast.isTSAsExpression() || cast.node.typeAnnotation !== path.node)
    return false;
  const propsMember = cast.parentPath;
  if (
    (!propsMember.isMemberExpression() &&
      !propsMember.isOptionalMemberExpression()) ||
    propsMember.node.computed ||
    !t.isIdentifier(propsMember.node.property, { name: 'props' })
  )
    return false;
  const refMember = propsMember.parentPath;
  return (
    (refMember.isMemberExpression() ||
      refMember.isOptionalMemberExpression()) &&
    !refMember.node.computed &&
    t.isIdentifier(refMember.node.property, { name: 'ref' })
  );
}

function reactPropsRefType(): TSType {
  const fnRef = t.tsFunctionType(
    null,
    [
      Object.assign(t.identifier('node'), {
        typeAnnotation: t.tsTypeAnnotation(t.tsUnknownKeyword()),
      }),
    ],
    t.tsTypeAnnotation(t.tsVoidKeyword()),
  );
  const holderRef = t.tsTypeLiteral([
    t.tsPropertySignature(
      t.identifier('current'),
      t.tsTypeAnnotation(t.tsUnknownKeyword()),
    ),
  ]);
  const refProp = t.tsPropertySignature(
    t.identifier('ref'),
    t.tsTypeAnnotation(t.tsUnionType([fnRef, holderRef, t.tsNullKeyword()])),
  );
  refProp.optional = true;
  const propsProp = t.tsPropertySignature(
    t.identifier('props'),
    t.tsTypeAnnotation(
      t.tsIntersectionType([attrsType(), t.tsTypeLiteral([refProp])]),
    ),
  );
  propsProp.optional = true;
  return t.tsTypeLiteral([propsProp]);
}

function addTypeParams(
  target: NodePath<TSTypeParameterInstantiation> | null | undefined,
  index: number,
  into: NodePath[],
  react?: IReactBindings,
): void {
  if (!target?.node) return;
  const params = target.get('params');
  const item = Array.isArray(params) ? params[index] : undefined;
  if (!item) return;
  if (react && item.isTSIntersectionType()) {
    for (const member of item.get('types')) {
      if (
        member.isTSTypeReference() &&
        drawnName(member.node, react, member) === 'RefAttributes'
      ) {
        continue;
      }
      into.push(member);
    }
    return;
  }
  into.push(item);
}

function widenComponentPropConstraint(node: TSType): void {
  t.traverseFast(node, inner => {
    if (!t.isTSImportType(inner) || !inner.typeParameters) return;
    if (!t.isIdentifier(inner.qualifier, { name: 'DefineSetupFnComponent' })) {
      return;
    }
    const [first] = inner.typeParameters.params;
    if (first && t.isTSUnknownKeyword(first)) {
      inner.typeParameters.params[0] = attrsType();
    }
  });
}

function namedElementType(elementType: TSType): TSType {
  widenComponentPropConstraint(elementType);
  const displayMeta = t.tsTypeLiteral([
    Object.assign(
      t.tsPropertySignature(
        t.identifier('displayName'),
        t.tsTypeAnnotation(t.tsStringKeyword()),
      ),
      { optional: true },
    ),
    Object.assign(
      t.tsPropertySignature(
        t.identifier('name'),
        t.tsTypeAnnotation(t.tsStringKeyword()),
      ),
      { optional: true },
    ),
  ]);
  if (t.isTSUnionType(elementType)) {
    return t.tsUnionType(
      elementType.types.map(member =>
        t.isTSStringKeyword(member)
          ? member
          : t.tsIntersectionType([member, t.cloneNode(displayMeta)]),
      ),
    );
  }
  return t.isTSStringKeyword(elementType)
    ? elementType
    : t.tsIntersectionType([elementType, displayMeta]);
}

// Rewrites Vue-specific `ReactElement` uses before shared `retypeElements` drops type arguments
export function retypeVueElementSpecials(
  scope: NodePath,
  react: IReactBindings,
  twins: IReactivity & { isChildrenTyped: boolean },
): void {
  if (twins.hostAdapter !== VUE_HOST_ADAPTER) return;
  scope.traverse({
    TSTypeReference(path) {
      if (drawnName(path.node, react, path) !== ELEMENT_TYPE) return;
      if (isPropsRefAccess(path)) {
        path.replaceWith(reactPropsRefType());
        path.skip();
        return;
      }
      const params = path.node.typeParameters?.params;
      if (!params || params.length < 2) return;
      const typeParam = path.get('typeParameters');
      if (!typeParam.isTSTypeParameterInstantiation()) return;
      const paramPaths = typeParam.get('params');
      const elementTypePath = Array.isArray(paramPaths)
        ? paramPaths[1]
        : undefined;
      if (!elementTypePath) return;
      retypeElements(elementTypePath, react, twins);
      const elementType = namedElementType(t.cloneNode(elementTypePath.node));
      const typeMember = t.tsPropertySignature(
        t.identifier('type'),
        t.tsTypeAnnotation(elementType),
      );
      path.replaceWith(
        t.tsIntersectionType([
          twins.elementType(),
          t.tsTypeLiteral([typeMember]),
        ]),
      );
      path.skip();
    },
  });
}

// Finds prop-type arguments written on `forwardRef<R, P>` or `const C: React.FC<P>`
export function wrapperPropTypeNodes(
  fn: NodePath<IFunction>,
  react: IReactBindings,
): NodePath[] {
  const parts: NodePath[] = [];
  let current: NodePath = fn;
  while (current.parentPath?.isCallExpression()) {
    const call = current.parentPath;
    const called = reactCallName(call.node, react);
    if (called === REACT_API.forwardRef) {
      const typeArgs = call.get('typeParameters');
      if (typeArgs.isTSTypeParameterInstantiation()) {
        addTypeParams(typeArgs, 1, parts);
      }
    } else if (called !== REACT_API.memo) {
      break;
    }
    current = call;
  }
  const declarator = current.parentPath;
  if (!declarator?.isVariableDeclarator()) return parts;
  const id = declarator.get('id');
  if (!id.isIdentifier()) return parts;
  const annotation = id.get('typeAnnotation');
  if (!annotation.isTSTypeAnnotation()) return parts;
  const ref = annotation.get('typeAnnotation');
  if (!ref.isTSTypeReference()) return parts;
  const name = drawnName(ref.node, react, ref);
  if (!COMPONENT_TYPE_SET.has(name)) return parts;
  const typeArgs = ref.get('typeParameters');
  if (typeArgs.isTSTypeParameterInstantiation()) {
    addTypeParams(typeArgs, 0, parts, react);
  }
  return parts;
}
