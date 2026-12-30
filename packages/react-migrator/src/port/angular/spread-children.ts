import type { NodePath } from '@babel/traverse';
import type { ReturnStatement } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { isIgnorableChild } from './content-guards.ts';

function childPropertyIndex(
  object: import('@babel/types').ObjectExpression,
  childrenName: string,
): number {
  if (
    !object.properties.every(prop => t.isObjectProperty(prop) && !prop.computed)
  )
    return -1;
  const index = object.properties.findIndex(
    prop =>
      t.isObjectProperty(prop) &&
      t.isIdentifier(prop.key, { name: 'children' }) &&
      t.isIdentifier(prop.value, { name: childrenName }),
  );
  if (index !== object.properties.length - 1) return -1;
  const earlier = object.properties.slice(0, index);
  if (
    earlier.some(
      prop =>
        t.isObjectProperty(prop) &&
        (t.isIdentifier(prop.key, { name: 'children' }) ||
          t.isStringLiteral(prop.key, { value: 'children' })),
    )
  )
    return -1;
  return index;
}
// Body-derived props are wrapped in a generated memo before Angular reads them
function propsObject(
  init: import('@babel/types').Expression | null | undefined,
) {
  if (t.isObjectExpression(init)) return init;
  if (
    !t.isCallExpression(init) ||
    init.loc != null ||
    !t.isIdentifier(init.callee, { name: 'useMemo' })
  )
    return null;
  const [factory] = init.arguments;
  return t.isArrowFunctionExpression(factory) &&
    t.isObjectExpression(factory.body)
    ? factory.body
    : null;
}
// Explicit JSX children override the generated children field inside a single-use spread
function dropOverriddenChildren(returned: NodePath<ReturnStatement>): void {
  const argument = returned.get('argument');
  if (!argument.isJSXElement()) return;
  const hasChild = argument.node.children.some(
    child => !isIgnorableChild(child),
  );
  if (!hasChild) return;
  const attributes = argument.get('openingElement').get('attributes');
  for (const attribute of attributes) {
    if (
      !attribute.isJSXSpreadAttribute() ||
      !t.isIdentifier(attribute.node.argument)
    )
      continue;
    const binding = attribute.scope.getBinding(attribute.node.argument.name);
    if (
      !binding?.constant ||
      binding.referencePaths.length !== 1 ||
      !binding.path.isVariableDeclarator()
    )
      continue;
    const object = propsObject(binding.path.node.init);
    if (!object) continue;
    for (const property of object.properties) {
      if (
        !t.isSpreadElement(property) ||
        !t.isObjectExpression(property.argument)
      )
        continue;
      property.argument.properties = property.argument.properties.filter(
        part =>
          !t.isObjectProperty(part) ||
          part.loc != null ||
          !t.isIdentifier(part.key, { name: 'children' }),
      );
    }
  }
}
// A single-use props bag can carry its children as the root's projected content
export function projectSpreadChildren(
  returned: NodePath<ReturnStatement>,
  childrenName: string | null,
): void {
  dropOverriddenChildren(returned);
  const element = returned.node.argument;
  if (!childrenName || !t.isJSXElement(element) || element.children.length)
    return;
  const attrs = element.openingElement.attributes;
  if (attrs.filter(t.isJSXSpreadAttribute).length !== 1) return;
  for (const attribute of attrs) {
    if (
      !t.isJSXSpreadAttribute(attribute) ||
      !t.isIdentifier(attribute.argument)
    )
      continue;
    const binding = returned.scope.getBinding(attribute.argument.name);
    if (
      !binding?.constant ||
      binding.referencePaths.length !== 1 ||
      !binding.path.isVariableDeclarator()
    )
      continue;
    const object = propsObject(binding.path.node.init);
    if (!object) continue;
    const index = childPropertyIndex(object, childrenName);
    if (index < 0) continue;
    if (
      attrs.some(
        attr =>
          t.isJSXAttribute(attr) &&
          t.isJSXIdentifier(attr.name, { name: 'children' }),
      )
    )
      continue;
    object.properties.splice(index, 1);
    element.openingElement.selfClosing = false;
    element.closingElement = t.jsxClosingElement(
      t.cloneNode(element.openingElement.name),
    );
    element.children.push(t.jsxExpressionContainer(t.identifier(childrenName)));
    return;
  }
}
