// A call of `Children.toArray`, as `react` names the import in this file
import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  Expression,
  Identifier,
  Node,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { KEEP_TYPE_ARGUMENT } from './codegen.ts';
import { flowChildProps } from './flow-child-props.ts';
import { refuse } from './ledger.ts';
import { importedTypeName } from './open-types.ts';
import { NAMESPACE, REACT_MODULE, reactImportOf } from './react-shapes.ts';
import type { IReactBindings } from './react-shapes.ts';

const CHILDREN = 'Children';
const TO_ARRAY = 'toArray';
const MAP = 'map';
const FOR_EACH = 'forEach';
const ELEMENT_TYPE = 'ReactElement';
const LOOSE_TYPES: ReadonlySet<TSType['type']> = new Set([
  'TSAnyKeyword',
  'TSUnknownKeyword',
]);
export function childrenMethod(
  call: NodePath | null | undefined,
  react: IReactBindings,
): string | null {
  if (!call?.isCallExpression()) return null;
  const { callee } = call.node;
  if (
    !t.isMemberExpression(callee) ||
    callee.computed ||
    !t.isIdentifier(callee.property)
  )
    return null;
  const { object } = callee;
  const isNamespace =
    t.isMemberExpression(object, { computed: false }) &&
    t.isIdentifier(object.property, { name: CHILDREN });
  const root = isNamespace ? object.object : object;
  if (!t.isIdentifier(root)) return null;
  const imported = isNamespace ? NAMESPACE : CHILDREN;
  return reactImportOf(call, root.name, react) === imported
    ? callee.property.name
    : null;
}

export function lowerOnlyType(
  call: NodePath<CallExpression>,
  react: IReactBindings,
): void {
  if (childrenMethod(call, react) !== 'only') return;
  const cast = call.parentPath;
  if (!cast.isTSAsExpression()) return;
  const annotation = cast.get('typeAnnotation');
  if (
    !annotation.isTSTypeReference() ||
    importedTypeName(annotation, REACT_MODULE) !== ELEMENT_TYPE
  )
    return;
  const declaration = cast.parentPath;
  if (!declaration.isVariableDeclarator()) return;
  const { id } = declaration.node;
  if (!t.isObjectPattern(id) || id.properties.length !== 1) return;
  const [field] = id.properties;
  if (
    !t.isObjectProperty(field, { computed: false }) ||
    !t.isIdentifier(field.key, { name: 'type' })
  )
    return;
  if (!t.isIdentifier(field.value) || !t.isMemberExpression(call.node.callee))
    return;
  declaration.node.id = t.cloneNode(field.value);
  call.node.callee.property = t.identifier('onlyType');
  cast.replaceWith(call.node);
}

export const isReactChildrenToArray = (
  call: NodePath | null | undefined,
  react: IReactBindings,
): boolean => childrenMethod(call, react) === TO_ARRAY;

function isFragmentRef(
  node: Node,
  site: NodePath,
  react: IReactBindings,
): boolean {
  if (t.isIdentifier(node))
    return reactImportOf(site, node.name, react) === 'Fragment';
  if (!t.isMemberExpression(node, { computed: false })) return false;
  return (
    t.isIdentifier(node.object) &&
    t.isIdentifier(node.property, { name: 'Fragment' }) &&
    reactImportOf(site, node.object.name, react) === NAMESPACE
  );
}

// `Children.map` of a port already flattens fragments, so a callback never visits a fragment node
export function dropFragmentGuards(
  statement: NodePath,
  react: IReactBindings,
): void {
  statement.traverse({
    CallExpression(path) {
      const method = childrenMethod(path, react);
      if (method !== MAP && method !== FOR_EACH) return;
      const callback = path.get('arguments')[1];
      if (!callback?.isFunction()) return;
      callback.traverse({
        Function(inner) {
          inner.skip();
        },
        IfStatement(inner) {
          const { test, alternate } = inner.node;
          if (alternate || !t.isBinaryExpression(test, { operator: '===' }))
            return;
          if (
            isFragmentRef(test.left, inner, react) ||
            isFragmentRef(test.right, inner, react)
          )
            inner.remove();
        },
      });
    },
  });
}

export function typeOpaqueReactNode(param: NodePath<Identifier>): void {
  const annotation = param.get('typeAnnotation');
  if (!annotation.isTSTypeAnnotation()) return;
  const type = annotation.get('typeAnnotation');
  if (
    type.isTSTypeReference() &&
    importedTypeName(type, REACT_MODULE) === 'ReactNode'
  ) {
    type.replaceWith(t.tsUnknownKeyword());
  }
}

function readsChildInput(reference: NodePath, react: IReactBindings): boolean {
  const call = reference.parentPath;
  if (!call?.isCallExpression() || call.node.arguments[0] !== reference.node)
    return false;
  switch (childrenMethod(call, react)) {
    case TO_ARRAY:
    case MAP:
    case FOR_EACH:
    case 'count':
      return true;
    default:
      return false;
  }
}

export function typeChildInputs(scope: NodePath, react: IReactBindings): void {
  scope.traverse({
    Function(fn) {
      for (const param of fn.get('params')) {
        if (!param.isIdentifier()) continue;
        const binding = fn.scope.getBinding(param.node.name);
        if (!binding?.constant || binding.referencePaths.length === 0) continue;
        if (
          binding.referencePaths.every(reference =>
            readsChildInput(reference, react),
          )
        ) {
          typeOpaqueReactNode(param);
        }
      }
    },
  });
}

export function childCallbackReferences(
  call: NodePath<CallExpression>,
  method: string | null,
  index: 0 | 1,
): NodePath[] {
  if (method !== MAP && method !== FOR_EACH) return [];
  const callback = call.get('arguments')[index];
  if (!callback?.isFunction()) return [];
  const [parameter] = callback.node.params;
  if (!t.isIdentifier(parameter) || parameter.typeAnnotation) return [];
  const child = callback.scope.getBinding(parameter.name);
  return child?.constant ? child.referencePaths : [];
}

// Vue's Children helpers pass normalized props; a broad React element assertion loses that type
export function dropLooseChildCasts(
  call: NodePath<CallExpression>,
  react: IReactBindings,
): void {
  for (const reference of childCallbackReferences(
    call,
    childrenMethod(call, react),
    1,
  )) {
    const cast = reference.parentPath;
    if (!cast?.isTSAsExpression() || cast.node.expression !== reference.node)
      continue;
    const annotation = cast.get('typeAnnotation');
    if (
      !annotation.isTSTypeReference() ||
      importedTypeName(annotation, REACT_MODULE) !== ELEMENT_TYPE
    )
      continue;
    const props = annotation.node.typeParameters?.params ?? [];
    if (props.length <= 1 && props.every(each => LOOSE_TYPES.has(each.type)))
      cast.replaceWith(reference.node);
  }
}

// The `P` of `ReactElement<P>`: none for no type or `any`, a refusal for any other type.
// Kept apart so `toArrayProps` reads as its two steps
function elementProps(types: readonly TSType[]): TSType[] {
  const [argument, ...others] = types;
  if (argument === undefined || LOOSE_TYPES.has(argument.type)) return [];
  const typeName = t.isTSTypeReference(argument) ? argument.typeName : null;
  const name = t.isTSQualifiedName(typeName) ? typeName.right : typeName;
  const isElement =
    others.length === 0 && t.isIdentifier(name, { name: ELEMENT_TYPE });
  if (!isElement || !t.isTSTypeReference(argument))
    refuse('children read as elements of a type no rule knows');
  return argument.typeParameters?.params ?? [];
}

// The `P` of `Children.toArray<ReactElement<P>>(...)`, null for any other call
export function toArrayProps(
  call: NodePath<CallExpression>,
  react: IReactBindings,
): TSType[] | null {
  if (!isReactChildrenToArray(call, react)) return null;
  const params = elementProps(call.node.typeParameters?.params ?? []);
  if (params.length) return params;
  const program = call.findParent(path => path.isProgram());
  return program?.node.extra?.fromFlow ? flowChildProps(call) : [];
}

// Rewrites every `Children.toArray<ReactElement<P>>(content)` call under `root`
export function rewriteToArrayCalls(
  root: NodePath,
  react: IReactBindings,
  build: (content: Expression, params: TSType[]) => CallExpression,
): boolean {
  let hasMatch = false;
  root.traverse({
    CallExpression(path) {
      const params = toArrayProps(path, react);
      if (params === null) return;
      const [content] = path.node.arguments;
      if (!t.isExpression(content))
        return refuse('children read from a spread');
      const read = build(content, params);
      if (params.length) {
        read.typeParameters = t.tsTypeParameterInstantiation(params);
        read.extra = { ...read.extra, [KEEP_TYPE_ARGUMENT]: true };
      }
      path.replaceWith(read);
      path.skip();
      hasMatch = true;
    },
  });
  return hasMatch;
}
