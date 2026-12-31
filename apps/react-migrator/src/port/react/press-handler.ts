import type { NodePath } from '@babel/traverse';
import type {
  ArrowFunctionExpression,
  Expression,
  FunctionExpression,
  JSXOpeningElement,
  ObjectPattern,
  Program,
  TSPropertySignature,
  TSType,
} from '@babel/types';
import { babelTypes as t, importedNameOf } from '../../source-graph.ts';
import { ENGINE } from '../../oracle/runtime-mock.ts';
import { importedType } from '../codegen.ts';
import { isNativeImport } from '../native-value-imports.ts';
import { importedTypeName } from '../open-types.ts';
import { REACT_MODULE } from '../react-shapes.ts';
import { REACT_NATIVE_MODULE } from '../vue-sfc/sfc-imports.ts';

export const PRESS_PROP = 'onPress';
export const GESTURE_EVENT_NAME = 'GestureResponderEvent';

const RESPONDER_PROPS = new Set<string>([
  'onTouchStart',
  'onTouchStartCapture',
  'onTouchMove',
  'onTouchMoveCapture',
  'onTouchEnd',
  'onTouchEndCapture',
  'onTouchCancel',
  'onTouchCancelCapture',
  'onFocusCapture',
  'onBlurCapture',
  'onClickCapture',
  'onKeyDown',
  'onKeyDownCapture',
  'onKeyUp',
  'onKeyUpCapture',
  'onStartShouldSetResponder',
  'onStartShouldSetResponderCapture',
  'onMoveShouldSetResponder',
  'onMoveShouldSetResponderCapture',
  'onResponderGrant',
  'onResponderReject',
  'onResponderStart',
  'onResponderMove',
  'onResponderEnd',
  'onResponderRelease',
  'onResponderTerminate',
  'onResponderTerminationRequest',
] as const satisfies readonly (keyof import('@symbiote-native/components').IResponderProps)[]);

export function isHostPressTarget(
  opening: NodePath<JSXOpeningElement>,
  tags: ReadonlySet<string>,
): boolean {
  const { name } = opening.node;
  if (!t.isJSXIdentifier(name)) return false;
  if (tags.has(name.name)) return true;
  const binding = opening.scope.getBinding(name.name)?.path;
  if (!binding?.isImportSpecifier()) return false;
  const imported = importedNameOf(binding.node);
  return (
    isNativeImport(opening.scope, name.name, imported) &&
    tags.has(imported.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase())
  );
}

// Kept apart so `forwardedAlias` distinguishes direct attributes from inline callbacks
function forwardedEventAttribute(reference: NodePath): NodePath | null {
  const call = reference.parentPath;
  if (!call?.isCallExpression() && !call?.isOptionalCallExpression())
    return call;
  if (call.node.callee !== reference.node) return null;
  const fn = call.getFunctionParent();
  if (!fn?.isArrowFunctionExpression() && !fn?.isFunctionExpression())
    return null;
  const [event] = fn.node.params;
  if (!t.isIdentifier(event)) return null;
  if (!t.isIdentifier(call.node.arguments[0], { name: event.name }))
    return null;
  return fn.parentPath;
}

function forwardedAlias(
  pattern: NodePath<ObjectPattern>,
  tags: ReadonlySet<string>,
) {
  const property = pattern.node.properties.find(
    each =>
      t.isObjectProperty(each) &&
      t.isIdentifier(each.key, { name: PRESS_PROP }),
  );
  if (!t.isObjectProperty(property) || !t.isIdentifier(property.value))
    return null;
  const binding = pattern.scope.getBinding(property.value.name);
  if (!binding?.constant || !binding.referencePaths.length) return null;
  const isPressForwarded = binding.referencePaths.every(reference => {
    const expression = forwardedEventAttribute(reference);
    if (!expression?.isJSXExpressionContainer()) return false;
    const attribute = expression.parentPath;
    if (
      !attribute.isJSXAttribute() ||
      !t.isJSXIdentifier(attribute.node.name, { name: PRESS_PROP })
    )
      return false;
    const opening = attribute.parentPath;
    return opening.isJSXOpeningElement() && isHostPressTarget(opening, tags);
  });
  if (!isPressForwarded) return null;
  const annotation = pattern.get('typeAnnotation');
  if (!annotation.isTSTypeAnnotation()) return null;
  const props = annotation.get('typeAnnotation');
  if (!props.isTSTypeReference()) return null;
  const isWrapped =
    importedTypeName(props, REACT_MODULE) === 'PropsWithChildren';
  const type = isWrapped ? props.node.typeParameters?.params[0] : props.node;
  if (!t.isTSTypeReference(type) || !t.isIdentifier(type.typeName)) return null;
  return type.typeName.name;
}

export function replaceGestureEvent(type: NodePath<TSType>): boolean {
  if (
    !type.isTSTypeReference() ||
    importedTypeName(type, REACT_NATIVE_MODULE) !== GESTURE_EVENT_NAME
  )
    return false;
  type.replaceWith(importedType(ENGINE, 'ISymbioteEvent'));
  return true;
}

function retargetPressEvent(member: NodePath<TSPropertySignature>): boolean {
  const annotation = member.get('typeAnnotation');
  if (!annotation.isTSTypeAnnotation()) return false;
  const handler = annotation.get('typeAnnotation');
  if (!handler.isTSFunctionType()) return false;
  const [event] = handler.get('parameters');
  if (!event?.isIdentifier()) return false;
  const parameter = event.get('typeAnnotation');
  if (!parameter.isTSTypeAnnotation()) return false;
  return replaceGestureEvent(parameter.get('typeAnnotation'));
}

function retargetLiteralMember(
  body: NodePath<import('@babel/types').TSType>,
  propName: string,
): boolean {
  if (body.isTSIntersectionType()) {
    let changed = false;
    for (const part of body.get('types'))
      if (retargetLiteralMember(part, propName)) changed = true;
    return changed;
  }
  if (!body.isTSTypeLiteral()) return false;
  let changed = false;
  for (const member of body.get('members')) {
    if (
      !member.isTSPropertySignature() ||
      !t.isIdentifier(member.node.key, { name: propName })
    )
      continue;
    if (retargetPressEvent(member)) changed = true;
  }
  return changed;
}

export function retargetTypeAliasMember(
  program: NodePath<Program>,
  aliasName: string,
  propName: string,
): boolean {
  let changed = false;
  for (const statement of program.get('body')) {
    const decl = statement.isExportNamedDeclaration()
      ? statement.get('declaration')
      : statement;
    if (!decl.isTSTypeAliasDeclaration() || decl.node.id.name !== aliasName)
      continue;
    if (retargetLiteralMember(decl.get('typeAnnotation'), propName))
      changed = true;
  }
  return changed;
}

export { projectTouchableWithoutFeedbackProps } from './touchable-props.ts';
export {
  dropAnimatedComponentTypeArgs,
  retypeAnimatedComponentTypes,
  wrapNativeViewAnimatedArgs,
} from './animated-calls.ts';
export { retypeLocalHostComponentRefs } from './host-component-refs.ts';
export { keepRnFlatListForScrollWrapper } from './scroll-component-props.ts';
export { narrowViewPropsMember } from './narrow-view-props.ts';

function retargetFunctionParam(
  fn: NodePath<
    | ArrowFunctionExpression
    | FunctionExpression
    | import('@babel/types').FunctionDeclaration
  >,
): void {
  const [event] = fn.get('params');
  if (!event?.isIdentifier()) return;
  const parameter = event.get('typeAnnotation');
  if (!parameter.isTSTypeAnnotation()) return;
  replaceGestureEvent(parameter.get('typeAnnotation'));
}

function retargetIdentifierCallback(
  expr: NodePath<import('@babel/types').Identifier>,
): void {
  const binding = expr.scope.getBinding(expr.node.name);
  if (!binding?.constant) return;
  if (binding.path.isFunctionDeclaration()) {
    retargetFunctionParam(binding.path);
    return;
  }
  if (!binding.path.isVariableDeclarator()) return;
  const init = binding.path.get('init');
  if (init.isArrowFunctionExpression() || init.isFunctionExpression()) {
    retargetFunctionParam(init);
    return;
  }
  if (!init.isCallExpression()) return;
  const callee = init.get('callee');
  const isUseCallback =
    callee.isIdentifier({ name: 'useCallback' }) ||
    (callee.isMemberExpression({ computed: false }) &&
      t.isIdentifier(callee.node.property, { name: 'useCallback' }));
  if (!isUseCallback) return;
  const [firstArg] = init.get('arguments');
  if (
    firstArg?.isArrowFunctionExpression() ||
    firstArg?.isFunctionExpression()
  ) {
    retargetFunctionParam(firstArg);
  }
}

function retargetResponderExpression(expr: NodePath<Expression>): void {
  if (expr.isConditionalExpression()) {
    retargetResponderExpression(expr.get('consequent'));
    retargetResponderExpression(expr.get('alternate'));
    return;
  }
  if (expr.isLogicalExpression()) {
    retargetResponderExpression(expr.get('right'));
    return;
  }
  if (expr.isArrowFunctionExpression() || expr.isFunctionExpression()) {
    retargetFunctionParam(expr);
    return;
  }
  if (expr.isIdentifier()) retargetIdentifierCallback(expr);
}

export function retargetPressHandlers(
  program: NodePath<Program>,
  tags: ReadonlySet<string>,
): void {
  const aliases = new Set<string>();
  program.traverse({
    Function(path) {
      const [props] = path.get('params');
      if (!props?.isObjectPattern()) return;
      const name = forwardedAlias(props, tags);
      if (name) aliases.add(name);
    },
    JSXAttribute(path) {
      if (
        !t.isJSXIdentifier(path.node.name) ||
        !RESPONDER_PROPS.has(path.node.name.name)
      )
        return;
      const opening = path.parentPath;
      if (!opening?.isJSXOpeningElement() || !isHostPressTarget(opening, tags))
        return;
      const value = path.get('value');
      if (!value.isJSXExpressionContainer()) return;
      const expression = value.get('expression');
      if (expression.isExpression()) retargetResponderExpression(expression);
    },
  });
  for (const alias of aliases)
    retargetTypeAliasMember(program, alias, PRESS_PROP);
}

// `React.createElement(Comp, props)` from untyped JS: props objects were never checked
export function loosenMergedCreateProps(program: NodePath<Program>): void {
  if (!program.node.extra?.__dtsMerged) return;
  program.traverse({
    CallExpression(path) {
      const { callee, arguments: args } = path.node;
      const property = t.isMemberExpression(callee) ? callee.property : callee;
      if (!t.isIdentifier(property, { name: 'createElement' })) return;
      if (!t.isIdentifier(args[0]) || !t.isObjectExpression(args[1])) return;
      args[1] = t.tsAsExpression(args[1], t.tsAnyKeyword());
    },
  });
}
