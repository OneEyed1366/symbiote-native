import type { NodePath } from '@babel/traverse';
import type {
  Identifier,
  JSXElement,
  Node,
  ObjectMember,
  SpreadElement,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { refuse } from '../ledger.ts';
import { unwrapCasts } from '../react-shapes.ts';
import { TAG_KIND, attributeValue } from '../vue-sfc/template.ts';
import type { ITemplateHost } from '../vue-sfc/template.ts';
import { tagNameOf } from '../vue-tsx/component.ts';
import type { nativeViewsOf } from '../vue-tsx/sites.ts';

export function nativePropsAlias(
  tag: ReturnType<ITemplateHost['tagOf']>,
  name: string,
  binding: ReturnType<NodePath['scope']['getBinding']>,
  viewOf: ReturnType<typeof nativeViewsOf>,
): {
  isNative: boolean;
  isOnlyNative: boolean;
  propsAlias?: string | null;
  viewName?: string;
} {
  if (tag.kind === TAG_KIND.native) {
    return {
      isNative: true,
      isOnlyNative: true,
      propsAlias: viewOf(name)?.propsAlias,
    };
  }
  if (tag.kind !== TAG_KIND.component) {
    return { isNative: false, isOnlyNative: false };
  }
  const aliased = tag.isView ? null : aliasedNativeView(binding, viewOf);
  const isNative = Boolean(aliased || tag.isView);
  return {
    isNative,
    isOnlyNative: isNative || tag.isOnlyNative === true,
    propsAlias: aliased?.propsAlias,
    viewName: aliased?.spec.viewName,
  };
}

export function viewProp(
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

export function relaxExpectError(node: Node): void {
  const comments = node.leadingComments;
  if (!comments) return;
  for (const comment of comments) {
    if (/@ts-expect-error\b/.test(comment.value)) {
      comment.value = comment.value.replace(
        /@ts-expect-error\b/g,
        '@ts-ignore',
      );
    }
  }
}

export function toCreateElement(
  path: NodePath<JSXElement>,
  create: Identifier,
  propsType?: TSType,
  viewName?: string,
): void {
  const { node } = path;
  relaxExpectError(node);
  if (
    path.parentPath.isReturnStatement() &&
    path.parentPath.node.argument === node
  ) {
    relaxExpectError(path.parentPath.node);
  }
  const originalName = tagNameOf(node);
  const props = t.objectExpression(
    node.openingElement.attributes.map(viewProp),
  );
  const view = viewName
    ? t.stringLiteral(viewName)
    : t.identifier(originalName);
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
  if (viewName) {
    const program = path.scope.getProgramParent().path;
    program.scope.crawl();
    const binding = program.scope.getBinding(originalName);
    if (
      binding?.constant &&
      !binding.referenced &&
      binding.path.isVariableDeclarator()
    ) {
      binding.path.remove();
    }
  }
}

function aliasedNativeView(
  binding: ReturnType<NodePath['scope']['getBinding']>,
  viewOf: ReturnType<typeof nativeViewsOf>,
) {
  if (
    !binding?.constant ||
    !binding.scope.path.isProgram() ||
    !binding.path.isVariableDeclarator()
  )
    return null;
  let target: Node | null = binding.path.node.init ?? null;
  while (target) {
    const unwrapped = unwrapCasts(target);
    if (!t.isParenthesizedExpression(unwrapped)) {
      target = unwrapped;
      break;
    }
    target = unwrapped.expression;
  }
  return t.isIdentifier(target) ? viewOf(target.name) : null;
}
