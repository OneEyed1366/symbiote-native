import type { NodePath } from '@babel/traverse';
import type { CallExpression, Identifier, Node, TSType } from '@babel/types';
import { ENGINE } from '../oracle/runtime-mock.ts';
import { babelTypes as t } from '../source-graph.ts';
import { handlerEventType, importedType, optionalPropType } from './codegen.ts';
import { inputField, localInit } from './native-handler-types.ts';
import { isNativeImport } from './native-value-imports.ts';

const STYLE = 'style';
const COLOR = 'IColorValue';

function readsProps(site: NodePath, node: Node, child: Identifier): boolean {
  return (
    t.isMemberExpression(node, { computed: false }) &&
    t.isIdentifier(node.property, { name: 'props' }) &&
    t.isIdentifier(node.object) &&
    site.scope.getBinding(node.object.name)?.identifier === child
  );
}

function childField(site: NodePath, local: Identifier, child: Identifier) {
  const binding = site.scope.getBinding(local.name);
  if (!binding?.constant || !binding.path.isVariableDeclarator()) return null;
  const { id, init } = binding.path.node;
  if (!t.isObjectPattern(id) || !init) return null;
  const source =
    t.isLogicalExpression(init, { operator: '||' }) &&
    t.isObjectExpression(init.right)
      ? init.left
      : init;
  if (!readsProps(binding.path, source, child)) return null;
  for (const field of id.properties) {
    if (
      !t.isObjectProperty(field, { computed: false }) ||
      !t.isIdentifier(field.key)
    )
      continue;
    const value = t.isAssignmentPattern(field.value)
      ? field.value.left
      : field.value;
    if (value === binding.identifier) return field.key.name;
  }
  return null;
}

function colorField(
  site: NodePath<CallExpression>,
  child: Identifier,
  fields: Map<string, string>,
) {
  const { callee, arguments: args } = site.node;
  if (
    !t.isIdentifier(callee) ||
    !isNativeImport(site.scope, callee.name, 'processColor')
  )
    return;
  const [arg] = args;
  if (t.isIdentifier(arg)) {
    const name = childField(site, arg, child);
    if (name) fields.set(name, COLOR);
    return;
  }
  if (
    !t.isMemberExpression(arg, { computed: false }) ||
    !t.isIdentifier(arg.property)
  )
    return;
  if (readsProps(site, arg.object, child)) fields.set(arg.property.name, COLOR);
  if (
    !t.isIdentifier(arg.object) ||
    !['color', 'backgroundColor'].includes(arg.property.name)
  )
    return;
  if (childField(site, arg.object, child) === STYLE)
    fields.set(STYLE, 'ITextStyle');
}

function callbackInput(site: NodePath) {
  const call = site.parentPath;
  if (
    !call?.isCallExpression() ||
    call.node.arguments[0] !== site.node ||
    !t.isIdentifier(call.node.callee)
  )
    return null;
  const init = localInit(call, call.node.callee.name);
  const input = init?.isExpression() ? inputField(init, init.node) : null;
  return input?.key ? handlerEventType(input.type, input.key) : null;
}

function selectedField(reference: NodePath) {
  const index = reference.parentPath;
  if (
    !index?.isMemberExpression({ computed: true }) ||
    index.node.object !== reference.node
  )
    return null;
  const props = index.parentPath;
  if (
    !props.isOptionalMemberExpression({ computed: false }) ||
    !t.isIdentifier(props.node.property, { name: 'props' })
  )
    return null;
  const field = props.parentPath;
  if (
    !field.isOptionalMemberExpression({ computed: false }) ||
    !t.isIdentifier(field.node.property)
  )
    return null;
  const variable = field.parentPath;
  if (!variable.isVariableDeclarator() || !t.isIdentifier(variable.node.id))
    return null;
  const binding = variable.scope.getBinding(variable.node.id.name);
  if (!binding?.constant) return null;
  for (const use of binding.referencePaths) {
    const type = callbackInput(use);
    if (type) return optionalPropType(field.node.property.name, type);
  }
  return null;
}

// Для `filter` тип поля зависит от того, куда передают выбранный элемент
export function childOperation(call: NodePath<CallExpression>) {
  const member = call.parentPath;
  if (
    !member.isMemberExpression({ computed: false }) ||
    !t.isIdentifier(member.node.property)
  )
    return null;
  const operation = member.parentPath;
  if (!operation.isCallExpression() || operation.node.callee !== member.node)
    return null;
  const { name } = member.node.property;
  if (name !== 'filter') return { operation, name, filtered: null };
  const variable = operation.parentPath;
  if (!variable.isVariableDeclarator() || !t.isIdentifier(variable.node.id))
    return null;
  const binding = variable.scope.getBinding(variable.node.id.name);
  return binding?.constant
    ? { operation, name, filtered: binding.referencePaths }
    : null;
}

const MAP_METHOD = 'map';

export function flowChildProps(call: NodePath<CallExpression>): TSType[] {
  const use = childOperation(call);
  if (!use) return [];
  if (use.filtered) {
    const fields = use.filtered
      .map(selectedField)
      .filter(field => field !== null);
    return fields.length ? [t.tsIntersectionType(fields)] : [];
  }
  if (use.name !== MAP_METHOD) return [];
  const [callback] = use.operation.get('arguments');
  if (!callback?.isFunction()) return [];
  const [child] = callback.node.params;
  if (!t.isIdentifier(child) || child.typeAnnotation) return [];
  const fields = new Map<string, string>();
  callback.traverse({
    CallExpression: site => colorField(site, child, fields),
  });
  if (!fields.size) return [];
  const rest = t.tsTypeReference(
    t.identifier('Record'),
    t.tsTypeParameterInstantiation([t.tsStringKeyword(), t.tsUnknownKeyword()]),
  );
  const known = Array.from(fields, ([field, name]) =>
    optionalPropType(field, importedType(ENGINE, name)),
  );
  return [t.tsIntersectionType([rest, ...known])];
}
