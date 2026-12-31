import type { NodePath } from '@babel/traverse';
import type { Identifier, ImportDeclaration, Program } from '@babel/types';
import { babelTypes as t, importedNameOf, someNode } from '../source-graph.ts';
import { insertProjectedProps, isCodegenModule } from './native-prop-types.ts';
import { isTypeSpecifier } from './type-imports.ts';
import { importedType, optionalPropType } from './codegen.ts';
import { importedTypeName } from './open-types.ts';
import { REACT_NATIVE_MODULE } from './vue-sfc/sfc-imports.ts';
import { VUE_API, VUE_RUNTIME } from './vue-sfc/runtime-names.ts';
import {
  narrowViewPropsMember,
  narrowViewPropsMembers,
} from './react/narrow-view-props.ts';
import { PORT_TARGET, type IPortTarget } from './targets.ts';

export { projectTouchableWithoutFeedbackProps } from './react/touchable-props.ts';

// В RN обработчики нажатия объявляет сам компонент, у адаптера они уже есть в `IViewProps`
const VIEW_PRESS_KEYS = [
  'onPress',
  'onPressIn',
  'onPressOut',
  'onPressMove',
  'onLongPress',
] as const satisfies readonly (keyof import('@symbiote-native/angular').IElementProps)[];

function pressKeys() {
  return VIEW_PRESS_KEYS.map(name => t.tsLiteralType(t.stringLiteral(name)));
}

const OMIT = 'Omit';

function hasLocalOmit(program: NodePath<Program>): boolean {
  if (program.scope.hasBinding(OMIT)) return true;
  return someNode(program.node, node => {
    if (t.isTSTypeParameter(node)) return node.name === OMIT;
    return (
      (t.isTSTypeAliasDeclaration(node) || t.isTSInterfaceDeclaration(node)) &&
      node.id.name === OMIT
    );
  });
}

function addPressKeysToOmit(
  path: NodePath,
  name: import('@babel/types').Node,
): void {
  if (!t.isIdentifier(name, { name: OMIT })) return;
  const params = path.get('typeParameters');
  if (Array.isArray(params) || !params.isTSTypeParameterInstantiation()) return;
  const [source, keys] = params.get('params');
  if (
    !source?.isTSTypeReference() ||
    !keys ||
    importedTypeName(source, REACT_NATIVE_MODULE) !== 'ViewProps'
  )
    return;
  keys.replaceWith(t.tsUnionType([keys.node, ...pressKeys()]));
}

export function projectViewSubsets(
  program: NodePath<Program>,
  target: IPortTarget,
): void {
  if (hasLocalOmit(program)) return;
  if (target === PORT_TARGET.svelte)
    narrowViewPropsMember(
      program,
      REACT_NATIVE_MODULE,
      'children',
      'ViewProps',
    );
  if (
    target === PORT_TARGET.solid ||
    target === PORT_TARGET.vueSfc ||
    target === PORT_TARGET.vueTsx
  )
    narrowViewPropsMember(program, REACT_NATIVE_MODULE, 'ref', 'ViewProps');
  program.traverse({
    TSTypeReference(path) {
      addPressKeysToOmit(path, path.node.typeName);
    },
    TSExpressionWithTypeArguments(path) {
      addPressKeysToOmit(path, path.node.expression);
    },
  });
}

// Парсер спецификаций RN узнаёт `ViewProps` по имени и не раскрывает `Omit`
export function projectViewProps(
  statement: NodePath<ImportDeclaration>,
  program: NodePath<Program>,
  angularModule?: string,
  hasVueChildren = false,
) {
  for (const specifier of statement.node.specifiers) {
    const name = importedNameOf(specifier);
    const isText = !!angularModule && name === 'TextProps';
    if (
      (!isText && name !== 'ViewProps') ||
      !isTypeSpecifier(statement.node, specifier)
    )
      continue;
    if (hasLocalOmit(program)) return;
    if (isCodegenModule(program.node)) {
      narrowViewPropsMembers(
        program,
        REACT_NATIVE_MODULE,
        VIEW_PRESS_KEYS,
        'ViewProps',
      );
      return;
    }
    const local = specifier.local;
    specifier.local = statement.scope.generateUidIdentifier(name);
    const alias = nativeViewPropsAlias(local, specifier.local, {
      angularModule,
      isText,
      hasVueChildren,
    });
    insertProjectedProps(statement, specifier.local.name, [alias]);
  }
}

function nativeViewPropsAlias(
  local: Identifier,
  adapter: Identifier,
  {
    angularModule,
    isText,
    hasVueChildren,
  }: {
    angularModule: string | undefined;
    isText: boolean;
    hasVueChildren: boolean;
  },
) {
  const keys = isText ? [] : pressKeys();
  if (angularModule)
    keys.push(
      t.tsLiteralType(t.stringLiteral('style')),
      t.tsLiteralType(t.stringLiteral('styleProp')),
    );
  const args = t.tsTypeParameterInstantiation([
    t.tsTypeReference(t.cloneNode(adapter)),
    t.tsUnionType(keys),
  ]);
  const base = t.tsTypeReference(t.identifier(OMIT), args);
  if (!angularModule) {
    const type = hasVueChildren
      ? t.tsIntersectionType([
          base,
          optionalPropType(
            'children',
            importedType(VUE_RUNTIME, VUE_API.vnodeChild),
          ),
        ])
      : base;
    return t.tsTypeAliasDeclaration(t.identifier(local.name), null, type);
  }
  // До привязки к `styleProp` компонент получает весь массив стилей RN
  const style = importedType(
    angularModule,
    isText ? 'ITextStyle' : 'IViewStyle',
  );
  const type = importedType(angularModule, 'IStyleProp', style);
  return t.tsTypeAliasDeclaration(
    t.identifier(local.name),
    null,
    t.tsIntersectionType([base, optionalPropType('style', type)]),
  );
}

const GESTURE_EVENT = 'GestureResponderEvent';
const RESPONDER_GATE = /^on(?:Start|Move)ShouldSetResponder(?:Capture)?$/;

// Отдельно от `forwardResponderEventTypes`, чтобы проверка ссылки на параметр не раздувала обход
function responderGateOf(
  reference: NodePath,
  enclosing: import('@babel/traverse').Scope,
) {
  const invocation = reference.parentPath;
  if (
    !invocation?.isCallExpression() &&
    !invocation?.isOptionalCallExpression()
  )
    return null;
  const { callee, arguments: args } = invocation.node;
  if (
    args[0] !== reference.node ||
    !t.isMemberExpression(callee, { computed: false })
  )
    return null;
  const { object, property } = callee;
  if (
    !t.isIdentifier(object) ||
    !t.isIdentifier(property) ||
    !RESPONDER_GATE.test(property.name)
  )
    return null;
  const receiver = enclosing.getBinding(object.name);
  if (!receiver || receiver !== reference.scope.getBinding(object.name))
    return null;
  return { receiver: object, property };
}

export function forwardResponderEventTypes(program: NodePath<Program>): void {
  program.traverse({
    TSTypeReference(path) {
      const parameter = path.parentPath?.parentPath;
      if (
        !parameter?.isIdentifier() ||
        importedTypeName(path, REACT_NATIVE_MODULE) !== GESTURE_EVENT
      )
        return;
      const binding = parameter.scope.getBinding(parameter.node.name);
      const enclosing = parameter.scope.parent;
      if (binding?.path !== parameter || !binding.constant || !enclosing)
        return;
      const props = binding.referencePaths.map(reference =>
        responderGateOf(reference, enclosing),
      );
      const [first] = props;
      if (
        !first ||
        !props.every(
          prop =>
            prop?.receiver.name === first.receiver.name &&
            prop.property.name === first.property.name,
        )
      )
        return;
      const name = t.tsQualifiedName(
        t.cloneNode(first.receiver),
        t.cloneNode(first.property),
      );
      const query = t.tsTypeQuery(name);
      const present = t.tsTypeReference(
        t.identifier('NonNullable'),
        t.tsTypeParameterInstantiation([query]),
      );
      const parameters = t.tsTypeReference(
        t.identifier('Parameters'),
        t.tsTypeParameterInstantiation([present]),
      );
      path.replaceWith(
        t.tsIndexedAccessType(parameters, t.tsLiteralType(t.numericLiteral(0))),
      );
    },
  });
}
