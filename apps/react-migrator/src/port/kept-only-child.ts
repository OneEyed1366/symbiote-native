import type { NodePath } from '@babel/traverse';
import type { CallExpression, Node } from '@babel/types';
import { babelTypes as t, someNode } from '../source-graph.ts';
import { CHILDREN } from './factory-children-helpers.ts';
import { thisMemberName } from '../this-member.ts';
import type { IKeptRun } from './kept-elements.ts';
import { childrenMethod } from './children-calls.ts';
import type { IReactBindings } from './react-shapes.ts';
import { importedTypeName } from './open-types.ts';
import {
  NAMESPACE,
  PROPS,
  REACT_MODULE,
  reactImportOf,
} from './react-shapes.ts';
import { PORT_TARGET } from './targets.ts';
import { PORT_RUNTIME } from './vue-sfc/runtime-names.ts';

function isOnlyChild(call: NodePath<CallExpression>, run: IKeptRun): boolean {
  const { callee } = call.node;
  if (!t.isMemberExpression(callee, { computed: false })) return false;
  if (!t.isIdentifier(callee.property, { name: 'only' })) return false;
  const { object } = callee;
  const name = PORT_RUNTIME.children;
  if (t.isIdentifier(object))
    return reactImportOf(call, object.name, run.react) === name;
  if (!t.isMemberExpression(object, { computed: false })) return false;
  if (
    !t.isIdentifier(object.property, { name }) ||
    !t.isIdentifier(object.object)
  )
    return false;
  return reactImportOf(call, object.object.name, run.react) === NAMESPACE;
}

export function readsPropsChildren(body: Node): boolean {
  return someNode(body, node => {
    if (t.isMemberExpression(node, { computed: false })) {
      if (thisMemberName(node.object) !== PROPS) return false;
      return t.isIdentifier(node.property, { name: CHILDREN });
    }
    if (!t.isVariableDeclarator(node)) return false;
    if (thisMemberName(node.init) !== PROPS || !t.isObjectPattern(node.id))
      return false;
    return node.id.properties.some(
      prop =>
        t.isObjectProperty(prop, { computed: false }) &&
        t.isIdentifier(prop.key, { name: CHILDREN }),
    );
  });
}

export function readsOnlyChild(
  scope: NodePath,
  react: IReactBindings,
): boolean {
  let reads = false;
  scope.traverse({
    CallExpression(path) {
      const [child] = path.node.arguments;
      if (
        childrenMethod(path, react) !== 'only' ||
        !t.isMemberExpression(child, { computed: false })
      )
        return;
      if (
        thisMemberName(child.object) === PROPS &&
        t.isIdentifier(child.property, { name: 'children' })
      )
        reads = true;
    },
  });
  return reads;
}

export function typeOnlyChild(scope: NodePath, run: IKeptRun): boolean {
  let readsSource = false;
  scope.traverse({
    TSAsExpression(path) {
      const call = path.get('expression');
      if (!call.isCallExpression() || !isOnlyChild(call, run)) return;
      const type = path.get('typeAnnotation');
      if (!type.isTSTypeReference()) return;
      if (importedTypeName(type, REACT_MODULE) !== 'ReactElement') return;
      const props = type.node.typeParameters?.params[0];
      if (!props) return;
      if (
        run.target === PORT_TARGET.solid ||
        run.target === PORT_TARGET.svelte
      ) {
        const [source] = call.node.arguments;
        readsSource ||=
          t.isMemberExpression(source, { computed: false }) &&
          thisMemberName(source.object) === PROPS &&
          t.isIdentifier(source.property, { name: 'children' });
        return;
      }
      if (
        run.target !== PORT_TARGET.vueSfc &&
        run.target !== PORT_TARGET.vueTsx
      )
        return;
      // `Children.only` normalizes a Vue slot's null `props` to `{}`
      const field = t.tsPropertySignature(
        t.identifier(PROPS),
        t.tsTypeAnnotation(t.cloneNode(props)),
      );
      type.replaceWith(
        t.tsIntersectionType([type.node, t.tsTypeLiteral([field])]),
      );
    },
  });
  return readsSource;
}
