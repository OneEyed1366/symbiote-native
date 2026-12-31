import type { NodePath } from '@babel/traverse';
import type { Expression, Program, TSType } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

function eventType(callee: Expression): TSType | null {
  let callback: TSType;
  if (t.isIdentifier(callee)) {
    callback = t.tsTypeQuery(t.identifier(callee.name));
  } else if (
    t.isCallExpression(callee) &&
    t.isIdentifier(callee.callee) &&
    callee.arguments.length === 0
  ) {
    callback = t.tsTypeReference(
      t.identifier('ReturnType'),
      t.tsTypeParameterInstantiation([
        t.tsTypeQuery(t.identifier(callee.callee.name)),
      ]),
    );
  } else return null;
  const present = t.tsTypeReference(
    t.identifier('NonNullable'),
    t.tsTypeParameterInstantiation([callback]),
  );
  const params = t.tsTypeReference(
    t.identifier('Parameters'),
    t.tsTypeParameterInstantiation([present]),
  );
  return t.tsIndexedAccessType(params, t.tsLiteralType(t.numericLiteral(0)));
}

export function typeForwardedEvents(program: NodePath<Program>): void {
  program.traverse({
    ArrowFunctionExpression(path) {
      const [param] = path.node.params;
      if (!t.isIdentifier(param) || param.typeAnnotation) return;
      if (!path.parentPath.isObjectProperty()) return;
      let type: TSType | null = null;
      path.traverse({
        'CallExpression|OptionalCallExpression'(call) {
          if (type || call.getFunctionParent() !== path) return;
          if (!call.isCallExpression() && !call.isOptionalCallExpression())
            return;
          const [arg] = call.node.arguments;
          if (
            !t.isIdentifier(arg, { name: param.name }) ||
            !t.isExpression(call.node.callee)
          )
            return;
          const callee = call.node.callee;
          let name = t.isIdentifier(callee) ? callee : null;
          if (t.isCallExpression(callee) && t.isIdentifier(callee.callee))
            name = callee.callee;
          if (
            !name ||
            !path.scope.getBinding(name.name) ||
            path.scope.getBinding(name.name) ===
              path.scope.getBinding(param.name)
          )
            return;
          type = eventType(callee);
        },
      });
      if (type) param.typeAnnotation = t.tsTypeAnnotation(type);
    },
  });
}
