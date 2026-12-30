import type { NodePath } from '@babel/traverse';
import type { Expression, FunctionDeclaration } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { restAttributes } from '../codegen.ts';
import { portNestedFactory } from './nested-factory.ts';
import { refuse } from '../ledger.ts';
import { isHeadlessComponentFactory } from './statement-dispatch.ts';
import {
  factoryParts,
  textRender,
  type ITextFactory,
} from '../named-factory.ts';
import { VUE_REF_NOTE, noInheritAttrs } from './component.ts';
import { portComponentFactory, renderProps } from './factory.ts';
import {
  PORT_RUNTIME,
  VUE_API,
  rewriteComponentHooks,
  type IHookRules,
} from './hooks.ts';

const ATTRS = 'attrs';
const SLOTS = 'slots';
const INNER_REF = 'innerRef';

// Слот читается при рендере, чтобы родитель мог менять содержимое `Text`
function factoryText(
  { root, props }: ITextFactory,
  slots: Expression,
  bind: Expression,
) {
  const children = t.react.buildChildren(root).map(child => {
    if (
      props.childrenName &&
      t.isIdentifier(child, { name: props.childrenName })
    ) {
      return t.optionalCallExpression(
        t.memberExpression(t.cloneNode(slots), t.identifier('default')),
        [],
        true,
      );
    }
    if (!t.isExpression(child) || t.isJSXElement(child))
      return refuse('unsupported text factory child');
    return child;
  });
  const ref = t.callExpression(t.cloneNode(bind), [t.identifier(INNER_REF)]);
  const fields = t.objectExpression([
    ...renderProps(root, INNER_REF),
    t.objectProperty(t.identifier('ref'), ref),
  ]);
  // Пустую строку Vue монтирует как границу фрагмента, которую `setText` не отрисует
  const child = t.identifier('child');
  child.typeAnnotation = t.tsTypeAnnotation(t.tsUnknownKeyword());
  const visible = t.arrowFunctionExpression(
    [child],
    t.binaryExpression('!==', t.identifier('child'), t.stringLiteral('')),
  );
  const filter = t.memberExpression(
    t.arrayExpression(children),
    t.identifier('filter'),
  );
  return t.callExpression(t.identifier(VUE_API.h), [
    t.stringLiteral('text'),
    fields,
    t.callExpression(filter, [visible]),
  ]);
}

function defineTextFactory(local: ITextFactory, rules: IHookRules) {
  const { init, body, props, pattern, annotation } = local;
  const input = init.scope.generateUidIdentifier('input');
  const bind = init.scope.generateUidIdentifier('bind');
  const slots = init.scope.generateUidIdentifier(SLOTS);
  const context = t.objectPattern([
    t.objectProperty(t.identifier(SLOTS), slots),
  ]);
  const attrs = init.scope.generateUidIdentifier(ATTRS);
  if (props.restName)
    context.properties.push(t.objectProperty(t.identifier(ATTRS), attrs));
  const node = factoryText(local, slots, bind);
  const render = textRender(local, rules, input, node);
  pattern.properties = props.kept;
  if (props.restName)
    render.body.unshift(restAttributes(props.restName, t.cloneNode(attrs)));
  const binder = t.callExpression(t.identifier(PORT_RUNTIME.hostRefProp), []);
  body.node.body.push(
    t.variableDeclaration('const', [t.variableDeclarator(bind, binder)]),
  );
  body.node.body.push(t.returnStatement(t.arrowFunctionExpression([], render)));
  rewriteComponentHooks(body, rules);
  input.typeAnnotation = annotation;
  const setup = t.arrowFunctionExpression([input, context], body.node);
  const names = t.arrayExpression(
    props.names.map(name => t.stringLiteral(name)),
  );
  const options = t.objectExpression([
    noInheritAttrs(),
    t.objectProperty(t.identifier('props'), names),
  ]);
  rules.runtime.add(PORT_RUNTIME.hostRefProp);
  rules.vueApis.add(VUE_API.defineComponent);
  rules.vueApis.add(VUE_API.h);
  init.replaceWith(
    t.callExpression(t.identifier(VUE_API.defineComponent), [setup, options]),
  );
}

function isPropsChildrenPass(
  element: import('@babel/types').JSXElement,
  props: import('@babel/types').Identifier | undefined,
): boolean {
  if (!props) return false;
  const children = t.react.buildChildren(element);
  if (children.length !== 1) return false;
  const [child] = children;
  return (
    t.isMemberExpression(child, { computed: false }) &&
    t.isIdentifier(child.object, { name: props.name }) &&
    t.isIdentifier(child.property, { name: 'children' })
  );
}

export function portVueFactory(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
): string[] {
  if (isHeadlessComponentFactory(fn, rules.react)) {
    return portComponentFactory(fn, rules, {
      allowsNull: true,
      preservesParamTypes: true,
    });
  }
  const parts = factoryParts(fn, rules, { allowsChildren: true });
  const { local, view } = parts;
  if (view.element.children.length > 0) {
    if (isPropsChildrenPass(view.element, parts.wrapper.props)) {
      return portComponentFactory(fn, rules, {
        allowsChildren: true,
        preservesParamTypes: true,
      });
    }
    return portNestedFactory(fn, parts, rules);
  }
  if (!local) return portComponentFactory(fn, rules);
  defineTextFactory(local, rules);
  return [VUE_REF_NOTE];
}
