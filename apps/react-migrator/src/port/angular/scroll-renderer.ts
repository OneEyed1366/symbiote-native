// Lowers `renderScrollComponent` JSX arrows into `{ component, props }` for Angular
import type { NodePath } from '@babel/traverse';
import type {
  Function as IFunction,
  JSXAttribute,
  JSXElement,
  JSXSpreadAttribute,
  ObjectExpression,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { TAG_KIND } from '../vue-sfc/template.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';

type ITagOf = ITsxComponentInput['tagOf'];

const RENDER_SCROLL_PROP = 'renderScrollComponent';

type IPropEntry = ObjectExpression['properties'][number];

function attributeEntry(
  attr: JSXAttribute | JSXSpreadAttribute,
): IPropEntry[] | null {
  if (t.isJSXSpreadAttribute(attr)) {
    return t.isObjectExpression(attr.argument)
      ? attr.argument.properties
      : [t.spreadElement(attr.argument)];
  }
  if (!t.isJSXIdentifier(attr.name)) return null;
  const key = t.identifier(attr.name.name);
  if (attr.value === null)
    return [t.objectProperty(key, t.booleanLiteral(true))];
  if (t.isStringLiteral(attr.value)) return [t.objectProperty(key, attr.value)];
  if (
    t.isJSXExpressionContainer(attr.value) &&
    t.isExpression(attr.value.expression)
  ) {
    return [t.objectProperty(key, attr.value.expression)];
  }
  return null;
}

function scrollDescriptorObject(
  element: JSXElement,
  tagOf: ITagOf,
): ObjectExpression | null {
  if (element.children.length > 0) return null;
  const tag = tagOf(element.openingElement.name);
  if (tag.kind !== TAG_KIND.component) return null;
  const entries: IPropEntry[] = [];
  for (const attr of element.openingElement.attributes) {
    const converted = attributeEntry(attr);
    if (converted === null) return null;
    entries.push(...converted);
  }
  return t.objectExpression([
    t.objectProperty(t.identifier('component'), t.identifier(tag.name)),
    t.objectProperty(t.identifier('props'), t.objectExpression(entries)),
  ]);
}

export function lowerAngularScrollRenderers(
  fn: NodePath<IFunction>,
  tagOf: ITagOf,
): void {
  fn.traverse({
    JSXAttribute(path) {
      if (!t.isJSXIdentifier(path.node.name, { name: RENDER_SCROLL_PROP }))
        return;
      const value = path.node.value;
      if (!t.isJSXExpressionContainer(value)) return;
      const callback = value.expression;
      if (
        !t.isArrowFunctionExpression(callback) &&
        !t.isFunctionExpression(callback)
      )
        return;
      if (callback.params.length > 1) return;
      const [firstParam] = callback.params;
      if (firstParam && !t.isIdentifier(firstParam)) return;
      if (!t.isJSXElement(callback.body)) return;
      const lowered = scrollDescriptorObject(callback.body, tagOf);
      if (lowered === null) return;
      callback.body = lowered;
    },
  });
}
