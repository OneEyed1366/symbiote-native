import type { NodePath } from '@babel/traverse';
import type { Identifier, Program } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { isNativeImport } from '../native-value-imports.ts';

const CREATE_ANIMATED_COMPONENT = 'createAnimatedComponent';

// RN takes the component type as `createAnimatedComponent<T>`, while the adapter takes props `P`
export function dropAnimatedComponentTypeArgs(
  program: NodePath<Program>,
): void {
  program.traverse({
    CallExpression(path) {
      if (!path.node.typeParameters || path.node.arguments.length === 0) return;
      const callee = path.node.callee;
      if (
        !t.isMemberExpression(callee, { computed: false }) ||
        !t.isIdentifier(callee.object) ||
        !t.isIdentifier(callee.property, { name: CREATE_ANIMATED_COMPONENT })
      )
        return;
      if (!isNativeImport(path.scope, callee.object.name, 'Animated')) return;
      path.node.typeParameters = null;
    },
  });
}

// `bindViewNames` emits tag strings, which `createAnimatedComponent` rejects
export function wrapNativeViewAnimatedArgs(
  program: NodePath<Program>,
  nativeLocals: ReadonlySet<string>,
  create: Identifier,
): void {
  if (nativeLocals.size === 0) return;
  const wrapCall = (
    path: NodePath<
      | import('@babel/types').CallExpression
      | import('@babel/types').OptionalCallExpression
    >,
  ): void => {
    const callee = path.node.callee;
    const isAnimatedCall =
      (t.isMemberExpression(callee, { computed: false }) ||
        t.isOptionalMemberExpression(callee, { computed: false })) &&
      t.isIdentifier(callee.property, { name: CREATE_ANIMATED_COMPONENT });
    if (!isAnimatedCall) return;
    const [first] = path.node.arguments;
    if (!t.isIdentifier(first) || !nativeLocals.has(first.name)) return;
    const props = path.scope.generateUidIdentifier('props');
    props.typeAnnotation = t.tsTypeAnnotation(t.tsObjectKeyword());
    path.node.arguments[0] = t.arrowFunctionExpression(
      [props],
      t.callExpression(t.cloneNode(create), [
        t.cloneNode(first),
        t.cloneNode(props),
      ]),
    );
  };
  program.traverse({
    CallExpression: wrapCall,
    OptionalCallExpression: wrapCall,
  });
}
