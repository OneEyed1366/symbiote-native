import type { JSXAttribute, JSXElement, ReturnStatement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { lazyNativeViewName } from '../svelte/lazy-native.ts';
import {
  dynamicNativeViewProps,
  isDynamicNativeViewTag,
} from '../native-views.ts';
import { refuse } from '../ledger.ts';
import { PORT_RUNTIME } from '../vue-sfc/hooks.ts';
import { TAG_KIND } from '../vue-sfc/template.ts';
import {
  renameTag,
  tagNameOf,
  typeHandlers,
  valueAttribute,
} from '../vue-tsx/component.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';

const VIEW_ATTRIBUTE = 'view';
const WEBVIEW_SOURCE_DIRECTIVE =
  /^\s*@ts-expect-error (?:source is old arch|old arch only)\s*$/;

// `NativeView` accepts the legacy `source` alongside the props in the codegen spec
function dropWebViewSourceDirective(element: JSXElement): void {
  const { attributes } = element.openingElement;
  const hasNewSource = attributes.some(
    attr =>
      t.isJSXAttribute(attr) &&
      t.isJSXIdentifier(attr.name, { name: 'newSource' }),
  );
  if (!hasNewSource) return;
  const index = attributes.findIndex(
    attr =>
      t.isJSXAttribute(attr) &&
      t.isJSXIdentifier(attr.name, { name: 'source' }),
  );
  const source = attributes[index];
  const directive = source?.leadingComments?.find(comment =>
    WEBVIEW_SOURCE_DIRECTIVE.test(comment.value),
  );
  if (source === undefined || directive === undefined) return;
  source.leadingComments = source.leadingComments?.filter(
    comment => comment !== directive,
  );
  // Comments between attributes also attach to the preceding attribute
  const previous = attributes[index - 1];
  if (previous !== undefined)
    previous.trailingComments = previous.trailingComments?.filter(
      comment => comment !== directive,
    );
}

// Tag and prop conversion stay here so the component traversal can focus on refs
export function rewriteSolidElement(
  node: JSXElement,
  input: ITsxComponentInput,
  providers: JSXAttribute[],
): void {
  const tag = input.tagOf(node.openingElement.name);
  if (lazyNativeViewName(tagNameOf(node), input.fn) === 'AndroidDrawerLayout') {
    renameTag(node, PORT_RUNTIME.drawerLayout);
    input.rules.runtime.add(PORT_RUNTIME.drawerLayout);
    return;
  }
  if (tag.kind === TAG_KIND.provider) {
    providers.push(valueAttribute(node) ?? refuse('Provider without a value'));
    return;
  }
  if (
    tag.kind === TAG_KIND.native ||
    (tag.kind === TAG_KIND.component && tag.isView) ||
    isDynamicNativeViewTag(
      tagNameOf(node),
      input.fn.scope,
      input.file,
      input.readFile,
    )
  ) {
    const local = tagNameOf(node);
    const propsAlias =
      input.nativePropsOf(local) ??
      dynamicNativeViewProps(local, input.fn.scope);
    if (propsAlias !== null) typeHandlers(node, propsAlias);
    dropWebViewSourceDirective(node);
    const view = t.jsxAttribute(
      t.jsxIdentifier(VIEW_ATTRIBUTE),
      t.jsxExpressionContainer(t.identifier(local)),
    );
    node.openingElement.attributes.unshift(view);
    renameTag(node, PORT_RUNTIME.nativeView);
    input.rules.runtime.add(PORT_RUNTIME.nativeView);
    return;
  }
  if (tag.name !== tagNameOf(node)) renameTag(node, tag.name);
}

// The body runs once, so later changes are read through an accessor or from markup
export function keepFollowed(
  providers: JSXAttribute[],
  returned: ReturnStatement,
): void {
  // A Provider takes an accessor
  for (const { value } of providers) {
    if (!t.isJSXExpressionContainer(value) || !t.isExpression(value.expression))
      refuse('Provider without a value');
    value.expression = t.arrowFunctionExpression([], value.expression);
  }
  // A root that chooses or calls goes inside markup
  const root = returned.argument;
  if (
    t.isConditionalExpression(root) ||
    t.isLogicalExpression(root) ||
    t.isCallExpression(root)
  ) {
    const held = t.jsxExpressionContainer(root);
    returned.argument = t.jsxFragment(
      t.jsxOpeningFragment(),
      t.jsxClosingFragment(),
      [held],
    );
  }
}
