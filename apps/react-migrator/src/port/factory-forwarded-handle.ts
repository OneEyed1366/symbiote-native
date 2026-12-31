import { babelTypes as t } from '../source-graph.ts';
import { importedType, optionalPropType } from './codegen.ts';
import { REACT_API } from './react-shapes.ts';
import type { factoryComponent } from './vue-sfc/factory.ts';
import { hookNameOf } from './vue-sfc/hook-rules.ts';
import type { IHookRules } from './vue-sfc/hooks.ts';

export function bindFactoryHandle(
  wrapper: ReturnType<typeof factoryComponent>,
  rules: IHookRules,
): void {
  const { returned, props, refName, body } = wrapper;
  if (!t.isIdentifier(props) || !refName || !t.isCallExpression(returned.node))
    return;
  const [handle, propsType] = returned.node.typeParameters?.params ?? [];
  if (!handle || !propsType) return;
  if (!props.typeAnnotation) {
    props.typeAnnotation = t.tsTypeAnnotation(
      t.tsIntersectionType([
        t.cloneNode(propsType, true),
        optionalPropType(
          'ref',
          importedType('react', 'Ref', t.cloneNode(handle, true)),
        ),
      ]),
    );
  }
  body.traverse({
    CallExpression(path) {
      if (hookNameOf(path.node, rules) !== REACT_API.useImperativeHandle)
        return;
      const [target, create] = path.node.arguments;
      if (!t.isIdentifier(target, { name: refName })) return;
      if (!t.isArrowFunctionExpression(create) || create.returnType) return;
      create.returnType = t.tsTypeAnnotation(t.cloneNode(handle, true));
    },
  });
  const binding = body.scope.getBinding(refName);
  for (const path of binding?.referencePaths ?? []) {
    path.replaceWith(
      t.memberExpression(t.identifier(props.name), t.identifier('ref')),
    );
  }
}
