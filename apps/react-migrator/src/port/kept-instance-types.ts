import type { NodePath } from '@babel/traverse';
import type { Node, Statement } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { COMPONENT_BASES } from './class-components.ts';
import { importOf } from './native-views.ts';
import { REACT_MODULE } from './react-shapes.ts';
import type { IKeptRun } from './kept-elements.ts';
import { PORT_TARGET } from './targets.ts';
import type { IPortTarget } from './targets.ts';
import { PORT_RUNTIME } from './vue-sfc/runtime-names.ts';

const KEPT_TARGETS: ReadonlySet<IPortTarget> = new Set([
  PORT_TARGET.vueSfc,
  PORT_TARGET.vueTsx,
  PORT_TARGET.solid,
  PORT_TARGET.svelte,
  PORT_TARGET.angular,
]);

function isPortedComponentBase(
  typeName: Node,
  run: IKeptRun,
  allowAmbient: boolean,
): boolean {
  const isQualified = t.isTSQualifiedName(typeName);
  const from = isQualified ? typeName.left : typeName;
  const named = isQualified ? typeName.right : typeName;
  if (!t.isIdentifier(from) || !t.isIdentifier(named)) return false;
  if (!COMPONENT_BASES.has(named.name)) return false;
  const imported = importOf(run.program.node.body, from.name)?.source.value;
  if (imported === REACT_MODULE) return true;
  // Angular handles ambient `React.Component` in `retypeAmbientAngularComponentInstances`
  return (
    allowAmbient &&
    run.target !== PORT_TARGET.angular &&
    imported === undefined &&
    isQualified &&
    from.name === 'React' &&
    !run.program.scope.hasBinding('React')
  );
}

function retypeComponentBase(node: Node, run: IKeptRun): void {
  const isRef = t.isTSTypeReference(node);
  if (!isRef && !t.isTSExpressionWithTypeArguments(node)) return;
  const target = isRef ? node.typeName : node.expression;
  // Leave generic `React.Component<Props>` for native command stub ref alignment
  if (!isPortedComponentBase(target, run, !node.typeParameters)) return;
  const replacement = t.identifier(PORT_RUNTIME.portedComponent);
  if (isRef) {
    node.typeName = replacement;
    // React.Component<P, S, SS> has three arguments; PortedComponent takes props and state
    if (node.typeParameters && node.typeParameters.params.length > 2)
      node.typeParameters = t.tsTypeParameterInstantiation(
        node.typeParameters.params.slice(0, 2),
      );
  } else node.expression = replacement;
  run.runtime.add(PORT_RUNTIME.portedComponent);
}

// `parent?: Component` names an instance of a class, which is a `PortedComponent` in a port
export function retypeInstances(
  statement: NodePath<Statement>,
  run: IKeptRun,
): void {
  if (!KEPT_TARGETS.has(run.target)) return;
  statement.traverse({
    TSTypeReference({ node, parentPath }) {
      // A props type only: a component's own signature is left to its target
      const isTyped =
        parentPath.isTSTypeAnnotation() || parentPath.isTSAsExpression();
      if (!isTyped && !parentPath.isTSUnionType()) return;
      retypeComponentBase(node, run);
    },
    TSExpressionWithTypeArguments({ node, parentPath }) {
      if (!parentPath.isTSInterfaceDeclaration()) return;
      retypeComponentBase(node, run);
    },
  });
}
