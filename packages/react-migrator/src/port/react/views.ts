import type { NodePath, Visitor } from '@babel/traverse';
import type {
  Function as IFunction,
  Identifier,
  JSXElement,
  ObjectMember,
  SpreadElement,
  TSType,
} from '@babel/types';
import { babelTypes as t, someNode } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import type { IReactBindings } from '../react-shapes.ts';
import { importedType } from '../codegen.ts';
import { isCreateContext, REACT_MODULE } from '../react-shapes.ts';
import { nativeFlowRef } from './flow-hooks.ts';
import { hostNodeType } from '../react-types.ts';
import { lowerViewChoices } from '../vue-sfc/chosen-views.ts';
import { TAG_KIND, attributeValue, refValueOf } from '../vue-sfc/template.ts';
import type { ITemplateHost } from '../vue-sfc/template.ts';
import { renameTag, tagNameOf, typeHandlers } from '../vue-tsx/component.ts';
import type { nativeViewsOf } from '../vue-tsx/sites.ts';

function viewProp(
  attribute: JSXElement['openingElement']['attributes'][number],
): ObjectMember | SpreadElement {
  if (t.isJSXSpreadAttribute(attribute))
    return t.spreadElement(attribute.argument);
  if (!t.isJSXIdentifier(attribute.name))
    return refuse('namespaced JSX attribute');
  const { name } = attribute.name;
  const key = t.isValidIdentifier(name)
    ? t.identifier(name)
    : t.stringLiteral(name);
  return t.objectProperty(
    key,
    attributeValue(attribute) ?? t.booleanLiteral(true),
  );
}

// TypeScript takes no view-name string as a JSX tag, so React creates the view by that name
function toCreateElement(
  path: NodePath<JSXElement>,
  create: Identifier,
  propsType?: TSType,
): void {
  const { node } = path;
  const props = t.objectExpression(
    node.openingElement.attributes.map(viewProp),
  );
  const view = t.identifier(tagNameOf(node));
  const children = t.react
    .buildChildren(node)
    .map(child =>
      t.isJSXSpreadChild(child) ? t.spreadElement(child.expression) : child,
    );
  const call = t.callExpression(t.cloneNode(create), [
    view,
    props,
    ...children,
  ]);
  if (propsType)
    call.typeParameters = t.tsTypeParameterInstantiation([propsType]);
  const isJsxChild =
    path.parentPath.isJSXElement() || path.parentPath.isJSXFragment();
  path.replaceWith(isJsxChild ? t.jsxExpressionContainer(call) : call);
}

function nativeCallbackProps(
  element: JSXElement,
  adapter: string,
): TSType | undefined {
  const callback = refValueOf(element);
  if (
    !t.isArrowFunctionExpression(callback) &&
    !t.isFunctionExpression(callback)
  )
    return undefined;
  const [node] = callback.params;
  if (t.isIdentifier(node) && !node.typeAnnotation) {
    node.typeAnnotation = t.tsTypeAnnotation(
      t.tsUnionType([hostNodeType(adapter), t.tsNullKeyword()]),
    );
  }
  // Inferring props through a ref that mentions its own class can also depend on `render`'s type
  return t.tsTypeReference(
    t.identifier('Record'),
    t.tsTypeParameterInstantiation([t.tsStringKeyword(), t.tsUnknownKeyword()]),
  );
}

function typeNativeRender(path: NodePath<JSXElement>, propsType: TSType): void {
  const returned = path.parentPath;
  if (!returned.isReturnStatement() || returned.node.argument !== path.node)
    return;
  const body = returned.parentPath;
  if (!body.isBlockStatement() || body.node.body.at(-1) !== returned.node)
    return;
  const method = body.parentPath;
  if (!method.isClassMethod()) return;
  const { node } = method;
  const isSyncRender =
    !node.computed &&
    !node.async &&
    !node.generator &&
    t.isIdentifier(node.key, { name: 'render' });
  if (!isSyncRender || node.returnType) return;
  const earlier = body.node.body.slice(0, -1);
  if (
    earlier.some(statement =>
      someNode(statement, each => t.isReturnStatement(each)),
    )
  )
    return;
  node.returnType = t.tsTypeAnnotation(
    importedType(REACT_MODULE, 'ReactElement', t.cloneNode(propsType)),
  );
}

type IReactViews = {
  adapter: string;
  tagOf: ITemplateHost['tagOf'];
  viewOf: ReturnType<typeof nativeViewsOf>;
  create: Identifier;
  react: IReactBindings;
};

function useContextTag(
  path: NodePath<JSXElement>,
  react: IReactBindings,
): void {
  const { name } = path.node.openingElement;
  if (!t.isJSXMemberExpression(name) || name.property.name !== 'Provider')
    return;
  if (!t.isJSXIdentifier(name.object) || !/^[A-Z]/.test(name.object.name))
    return;
  const binding = path.scope.getBinding(name.object.name);
  if (
    !binding?.constant ||
    !binding.scope.path.isProgram() ||
    !binding.path.isVariableDeclarator()
  )
    return;
  const { id, init } = binding.path.node;
  if (t.isIdentifier(id) && isCreateContext(init, react))
    renameTag(path.node, name.object.name);
}

export function reactViewVisitor({
  adapter,
  tagOf,
  viewOf,
  create,
  react,
}: IReactViews): Visitor {
  const choices = new WeakMap<IFunction, ITemplateHost['tagOf']>();
  // Only native tags give `ref` the host type, a component can expose its own handle
  function nativeRefProps(path: NodePath<JSXElement>) {
    const program = path.scope.getProgramParent().path;
    if (program.node.extra?.fromFlow) nativeFlowRef(path, react, adapter);
    const propsType = nativeCallbackProps(path.node, adapter);
    if (propsType) typeNativeRender(path, propsType);
    return propsType;
  }

  // Resolve each choice where it is declared, even when a nested render uses it
  function resolveChoices(owner: NodePath<IFunction>): ITemplateHost['tagOf'] {
    const cached = choices.get(owner.node);
    if (cached) return cached;
    const resolve = lowerViewChoices(
      {
        fn: owner,
        react,
        tagOf(candidate) {
          if (!t.isJSXIdentifier(candidate)) return tagOf(candidate);
          const local = owner.scope.getBinding(candidate.name);
          if (!local || local.scope.path.isProgram()) return tagOf(candidate);
          return { kind: TAG_KIND.component, name: candidate.name };
        },
        keepsReactComponents: true,
      },
      false,
    );
    choices.set(owner.node, resolve);
    return resolve;
  }

  return {
    JSXElement: {
      exit(path) {
        const { name } = path.node.openingElement;
        if (!t.isJSXIdentifier(name)) return useContextTag(path, react);
        const binding = path.scope.getBinding(name.name);
        const owner = binding?.path.getFunctionParent();
        const resolve = owner ? resolveChoices(owner) : tagOf;
        const tag = resolve(name);
        if (tag.kind === TAG_KIND.provider) return;
        if (tag.kind === TAG_KIND.component) {
          renameTag(path.node, tag.name);
          if (!tag.isView) return;
        }
        const isNativeSpec = tag.kind === TAG_KIND.native;
        const propsAlias = isNativeSpec
          ? viewOf(name.name)?.propsAlias
          : undefined;
        if (propsAlias) typeHandlers(path.node, propsAlias);
        const isOnlyNative = isNativeSpec || tag.isOnlyNative === true;
        toCreateElement(
          path,
          create,
          isOnlyNative ? nativeRefProps(path) : undefined,
        );
      },
    },
  };
}
