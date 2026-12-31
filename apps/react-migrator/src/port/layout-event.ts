import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  MemberExpression,
  Program,
  TSTypeLiteral,
  TSTypeReference,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { handlerEventType } from './codegen.ts';
import { importedTypeName } from './open-types.ts';
import { REACT_API, REACT_MODULE } from './react-shapes.ts';
import { PORT_RUNTIME } from './vue-sfc/runtime-names.ts';
import { REACT_NATIVE_MODULE } from './vue-sfc/sfc-imports.ts';

const LEFT_KEY = 'left';
const PARAMS_KEY = 'params';
const LAYOUT_FIELDS = [
  'x',
  'y',
  'width',
  'height',
] as const satisfies readonly (keyof import('react-native').LayoutRectangle)[];

function isWriteTarget(layout: NodePath<MemberExpression>): boolean {
  const parent = layout.parentPath;
  if (!parent) return false;
  if (parent.isAssignmentExpression() && layout.parentKey === LEFT_KEY)
    return true;
  if (parent.isForXStatement() && layout.parentKey === LEFT_KEY) return true;
  if (parent.isUpdateExpression()) return true;
  if (parent.isUnaryExpression({ operator: 'delete' })) return true;
  if (parent.isRestElement() || parent.isArrayPattern()) return true;
  return (
    parent.isObjectProperty() &&
    layout.parentKey === 'value' &&
    Boolean(parent.parentPath?.isObjectPattern())
  );
}

function layoutRectangleType(): TSTypeLiteral {
  return t.tsTypeLiteral(
    LAYOUT_FIELDS.map(name =>
      t.tsPropertySignature(
        t.identifier(name),
        t.tsTypeAnnotation(t.tsNumberKeyword()),
      ),
    ),
  );
}

// Вынесено отдельно, чтобы `TSTypeReference` не смешивал поиск параметра с обходом его чтений
function narrowParameterLayouts(parameter: NodePath): void {
  if (!parameter.isIdentifier()) return;
  const binding = parameter.scope.getBinding(parameter.node.name);
  if (binding?.path !== parameter || !binding.constant) return;
  for (const reference of binding.referencePaths) {
    const payload = reference.parentPath;
    const layout = payload?.parentPath;
    if (!payload?.isMemberExpression() || !layout?.isMemberExpression())
      continue;
    if (isWriteTarget(layout)) continue;
    if (!layout.matchesPattern(`${parameter.node.name}.nativeEvent.layout`))
      continue;
    layout.replaceWith(t.tsAsExpression(layout.node, layoutRectangleType()));
  }
}

// Kept apart from `narrowLayoutCallback` so type matching stays readable
function onLayoutPropsType(
  path: NodePath<CallExpression>,
): TSTypeReference | null {
  const types = path.get('typeParameters');
  if (!types.isTSTypeParameterInstantiation()) return null;
  const [signature] = types.get('params');
  if (!signature?.isTSTypeReference()) return null;
  if (!t.isIdentifier(signature.node.typeName, { name: 'NonNullable' }))
    return null;
  const args = signature.get('typeParameters');
  if (!args.isTSTypeParameterInstantiation()) return null;
  const [field] = args.get('params');
  if (!field?.isTSIndexedAccessType()) return null;
  const key = field.node.indexType;
  if (
    !t.isTSLiteralType(key) ||
    !t.isStringLiteral(key.literal, { value: 'onLayout' })
  )
    return null;
  const props = field.get('objectType');
  if (
    !props.isTSTypeReference() ||
    importedTypeName(props, REACT_NATIVE_MODULE) !== PORT_RUNTIME.viewProps
  )
    return null;
  return props.node;
}

function narrowLayoutCallback(path: NodePath<CallExpression>): void {
  if (!path.get('callee').referencesImport(REACT_MODULE, REACT_API.useCallback))
    return;
  const propsType = onLayoutPropsType(path);
  if (!propsType) return;
  const [callback] = path.get('arguments');
  if (!callback?.isFunction()) return;
  const [parameter] = callback.get('params');
  if (!parameter) return;
  // Non-React targets drop `useCallback`'s type argument, so keep the type on the param
  if (parameter.isIdentifier() && !parameter.node.typeAnnotation) {
    parameter.node.typeAnnotation = t.tsTypeAnnotation(
      handlerEventType(t.cloneNode(propsType, true), 'onLayout'),
    );
  }
  narrowParameterLayouts(parameter);
}

// `View` takes the general event; narrow only the rectangle emitted by Fabric's `topLayout`
export function narrowLayoutReads(program: NodePath<Program>): void {
  program.traverse({
    CallExpression: narrowLayoutCallback,
    TSTypeReference(path) {
      const annotation = path.parentPath;
      const parameter = annotation?.parentPath;
      if (!parameter || !annotation?.isTSTypeAnnotation()) return;
      const typeName = importedTypeName(path, REACT_NATIVE_MODULE);
      const isParam =
        parameter.isIdentifier() &&
        (parameter.listKey === PARAMS_KEY ||
          Boolean(
            parameter.parentPath?.isAssignmentPattern() &&
            parameter.parentPath.listKey === PARAMS_KEY,
          ));
      // SFC scripts strip types imported from `react-native`, so inline the rectangle on params
      if (typeName === 'LayoutRectangle' && isParam) {
        path.replaceWith(layoutRectangleType());
        return;
      }
      if (typeName !== 'LayoutChangeEvent') return;
      narrowParameterLayouts(parameter);
    },
  });
}
