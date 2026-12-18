import type { NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  Expression,
  JSXOpeningElement,
  ObjectPattern,
  TSType,
} from '@babel/types';
import { handlerEventType, importedType, optionalPropType } from './codegen.ts';
import { ENGINE } from '../oracle/runtime-mock.ts';
import { isNativeImport } from './native-value-imports.ts';
import { babelTypes as t } from '../source-graph.ts';
import { isLocalTypeReference } from './open-types.ts';
import {
  memoBody,
  REACT_API,
  reactCallName,
  type IReactBindings,
} from './react-shapes.ts';
import { typeDeclarationOf } from './vue-sfc/sfc-imports.ts';

export function localInit(site: NodePath, name: string) {
  const binding = site.scope.getBinding(name);
  if (!binding?.constant || !binding.path.isVariableDeclarator()) return null;
  return binding.path.get('init');
}

function typeEventCallback(
  field: NodePath,
  name: string,
  props: TSType,
  react: IReactBindings,
): void {
  const call = localInit(field, name);
  if (
    !call?.isCallExpression() ||
    reactCallName(call.node, react) !== REACT_API.useCallback
  )
    return;
  const [callback] = call.get('arguments');
  if (!callback?.isArrowFunctionExpression()) return;
  const [param] = callback.get('params');
  if (!param?.isObjectPattern()) return;
  const type = unresolvedAnnotation(param);
  if (!type) return;
  const event = handlerEventType(props, name);
  type.replaceWith(event);
  typeEventState(callback, event, react);
}

// Учитываем и локальные типы, т.к. `getBinding` не видит псевдонимы TypeScript
function unresolvedAnnotation(param: NodePath<ObjectPattern>) {
  const annotation = param.get('typeAnnotation');
  if (!annotation.isTSTypeAnnotation()) return null;
  const type = annotation.get('typeAnnotation');
  if (!type.isTSTypeReference() || type.node.typeParameters) return null;
  const id = type.get('typeName');
  if (
    !id.isIdentifier() ||
    id.scope.hasBinding(id.node.name) ||
    isLocalTypeReference(id)
  )
    return null;
  const program = id.findParent(path => path.isProgram());
  if (!program?.isProgram() || typeDeclarationOf(program, id.node.name))
    return null;
  return type;
}

// У спецификаций `NativeProps` может быть приватным, поэтому берём тип из конструктора
function choiceProps(use: NodePath, views: Iterable<Expression>) {
  const constructors: TSType[] = [];
  for (const view of views) {
    if (!t.isIdentifier(view)) return null;
    const binding = use.scope.getBinding(view.name)?.path;
    const declaration = binding?.parentPath;
    if (
      !binding?.isImportDefaultSpecifier() ||
      !declaration?.isImportDeclaration()
    )
      return null;
    const module = t.cloneNode(declaration.node.source);
    constructors.push(
      t.tsTypeQuery(t.tsImportType(module, t.identifier('default'))),
    );
  }
  const args = t.tsTypeParameterInstantiation([t.tsUnionType(constructors)]);
  const params = t.tsTypeReference(t.identifier('ConstructorParameters'), args);
  return t.tsIndexedAccessType(params, t.tsLiteralType(t.numericLiteral(0)));
}

export function typeChosenHandlers(
  uses: NodePath[],
  views: ReadonlyMap<Expression, string>,
  site: { react: IReactBindings; keepsReactComponents?: boolean },
): void {
  const program = uses[0]?.scope.getProgramParent().path;
  if (site.keepsReactComponents && !program?.node.extra?.fromFlow) return;
  for (const use of uses) {
    const opening = use.parentPath;
    if (!opening?.isJSXOpeningElement()) continue;
    const props = choiceProps(use, views.keys());
    if (props) typeSpreadHandlers(opening, props, site.react);
  }
}

function stateOfSetter(site: NodePath, name: string, react: IReactBindings) {
  const binding = site.scope.getBinding(name);
  if (
    !binding?.constant ||
    binding.references !== 1 ||
    !binding.path.isVariableDeclarator()
  )
    return null;
  const { id, init } = binding.path.node;
  if (!t.isArrayPattern(id) || !t.isIdentifier(id.elements[1], { name }))
    return null;
  if (
    !t.isCallExpression(init) ||
    init.typeParameters ||
    reactCallName(init, react) !== REACT_API.useState
  )
    return null;
  return init;
}

function onlyField(value: import('@babel/types').Node | undefined) {
  if (!t.isObjectExpression(value) || value.properties.length !== 1)
    return null;
  const [field] = value.properties;
  if (
    !t.isObjectProperty(field) ||
    field.computed ||
    !t.isIdentifier(field.key)
  )
    return null;
  return { name: field.key.name, value: field.value };
}

function payloadField(
  site: NodePath,
  name: string,
  callback: NodePath<ArrowFunctionExpression>,
) {
  const local = site.scope.getBinding(name);
  if (!local?.constant || !local.path.isVariableDeclarator()) return null;
  const { init, id } = local.path.node;
  if (!t.isIdentifier(init) || !t.isObjectPattern(id)) return null;
  const param = local.path.scope.getBinding(init.name)?.path;
  if (param?.node !== callback.node.params[0] || !param?.isObjectPattern())
    return null;
  return keyOf(param.node, init.name) === 'nativeEvent'
    ? keyOf(id, name)
    : null;
}

export function keyOf(pattern: ObjectPattern, alias: string) {
  for (const field of pattern.properties) {
    if (
      !t.isObjectProperty(field) ||
      field.computed ||
      !t.isIdentifier(field.key)
    )
      continue;
    if (t.isIdentifier(field.value, { name: alias })) return field.key.name;
  }
  return null;
}

function typeEventState(
  callback: NodePath<ArrowFunctionExpression>,
  event: TSType,
  react: IReactBindings,
): void {
  callback.traverse({
    CallExpression(path) {
      const { callee, arguments: args } = path.node;
      if (!t.isIdentifier(callee) || args.length !== 1) return;
      const update = onlyField(args[0]);
      if (!update || !t.isIdentifier(update.value)) return;
      const state = stateOfSetter(path, callee.name, react);
      if (!state) return;
      const initial = onlyField(state.arguments[0]);
      if (initial?.name !== update.name || !t.isNullLiteral(initial.value))
        return;
      const key = payloadField(path, update.value.name, callback);
      if (!key) return;
      const index = (name: string) => t.tsLiteralType(t.stringLiteral(name));
      const data = t.tsIndexedAccessType(
        t.cloneNode(event),
        index('nativeEvent'),
      );
      const type = t.tsUnionType([
        t.tsIndexedAccessType(data, index(key)),
        t.tsNullKeyword(),
      ]);
      const member = t.tsPropertySignature(
        t.identifier(update.name),
        t.tsTypeAnnotation(type),
      );
      state.typeParameters = t.tsTypeParameterInstantiation([
        t.tsTypeLiteral([member]),
      ]);
    },
  });
}

export function inputField(site: NodePath, read: Expression) {
  const owner = t.isMemberExpression(read) ? read.object : read;
  if (!t.isIdentifier(owner)) return null;
  const param = site.scope.getBinding(owner.name)?.path;
  if (param?.key !== 0 || !t.isFunction(param.parent)) return null;
  if (!param.isObjectPattern() && !param.isIdentifier()) return null;
  const annotation = param.node.typeAnnotation;
  if (!t.isTSTypeAnnotation(annotation)) return null;
  const type = annotation.typeAnnotation;
  if (param.isObjectPattern() && t.isIdentifier(read))
    return { type, key: keyOf(param.node, owner.name), param };
  if (
    !param.isIdentifier() ||
    !t.isMemberExpression(read, { computed: false }) ||
    !t.isIdentifier(read.property)
  )
    return null;
  return { type, key: read.property.name, param };
}

function flowInputs(site: NodePath, read: Expression, key: string) {
  const program = site.scope.getProgramParent().path;
  if (!program.isProgram() || !program.node.extra?.fromFlow) return null;
  const input = inputField(site, read);
  if (input?.key !== key || input.param.parentPath !== site.getFunctionParent())
    return null;
  const { type } = input;
  if (!t.isTSTypeReference(type) || !t.isIdentifier(type.typeName)) return null;
  const alias = typeDeclarationOf(program, type.typeName.name)?.node;
  if (!t.isTSTypeAliasDeclaration(alias)) return null;
  const value = alias.typeAnnotation;
  const inner =
    t.isTSTypeReference(value) &&
    t.isIdentifier(value.typeName, { name: 'Readonly' })
      ? value.typeParameters?.params[0]
      : value;
  return t.isTSTypeLiteral(inner) ? inner.members : null;
}

function typeForwardedField(
  site: NodePath,
  name: string,
  value: Expression,
  props: TSType,
): void {
  const color =
    t.isCallExpression(value) &&
    t.isIdentifier(value.callee) &&
    value.arguments.length === 1 &&
    isNativeImport(site.scope, value.callee.name, 'processColor');
  const read = color ? value.arguments[0] : value;
  if (!t.isExpression(read)) return;
  const members = flowInputs(site, read, name);
  if (
    !members ||
    members.some(
      member => !('key' in member) || t.isIdentifier(member.key, { name }),
    )
  )
    return;
  const type = color
    ? importedType(ENGINE, 'IColorValue')
    : t.tsIndexedAccessType(
        t.cloneNode(props),
        t.tsLiteralType(t.stringLiteral(name)),
      );
  members.push(...optionalPropType(name, type).members);
}

function typeSpreadHandlers(
  opening: NodePath<JSXOpeningElement>,
  props: TSType,
  react: IReactBindings,
) {
  for (const attr of opening.get('attributes')) {
    if (!attr.isJSXSpreadAttribute() || !t.isIdentifier(attr.node.argument))
      continue;
    const init = localInit(attr, attr.node.argument.name);
    if (!init?.isExpression()) continue;
    typeNativeFields(init, props, react);
  }
}

function typeNativeFields(
  init: NodePath<Expression>,
  props: TSType,
  react: IReactBindings,
): void {
  const object = memoBody(init.node, react);
  if (!t.isObjectExpression(object)) return;
  for (const field of object.properties) {
    if (
      !t.isObjectProperty(field, { computed: false }) ||
      !t.isIdentifier(field.key)
    )
      continue;
    if (field.shorthand) typeEventCallback(init, field.key.name, props, react);
    else if (t.isExpression(field.value))
      typeForwardedField(init, field.key.name, field.value, props);
  }
}
