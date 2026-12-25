import { parseExpression } from '@babel/parser';
import type { NodePath } from '@babel/traverse';
import type { Expression } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { hostNodeType } from './host-ref-types.ts';
import { PORT_RUNTIME, type IPortRuntime } from './vue-sfc/runtime-names.ts';
import type { ITag } from './vue-sfc/template.ts';

type IRefSite = {
  body: NodePath;
  localRefs: ReadonlySet<string>;
  propNames: ReadonlySet<string>;
  runtime: Set<IPortRuntime>;
  hoist: (name: string, value: Expression) => string;
};

function animatedBox(site: IRefSite, tag: string, name: string) {
  if (!site.localRefs.has(name)) return false;
  const { scope } = site.body;
  const declaration = scope.getBinding(tag)?.path.node;
  if (
    !t.isVariableDeclarator(declaration) ||
    !t.isCallExpression(declaration.init)
  )
    return false;
  const { callee } = declaration.init;
  if (
    !t.isMemberExpression(callee, { computed: false }) ||
    !t.isIdentifier(callee.property, { name: 'createAnimatedComponent' })
  )
    return false;
  const box = scope.getBinding(name)?.path.node;
  if (!t.isVariableDeclarator(box) || !t.isCallExpression(box.init))
    return false;
  box.init.typeParameters = t.tsTypeParameterInstantiation([
    hostNodeType('@symbiote-native/vue'),
  ]);
  return true;
}

export function vueComponentRef(site: IRefSite, tag: ITag, value: Expression) {
  if (tag.kind !== 'component' || tag.hasHandle || !t.isIdentifier(value))
    return null;
  if (
    !site.propNames.has(value.name) &&
    !animatedBox(site, tag.name, value.name)
  )
    return null;
  // Keep `bind` in setup so the next render can release the previous ref
  const factory = PORT_RUNTIME.hostRefProp;
  site.runtime.add(factory);
  const binder = parseExpression(
    `(() => {
    const bind = ${factory}();
    return (ref: Parameters<typeof bind>[0]) => (node: unknown) =>
      bind(ref)(node && typeof node === 'object' && '$el' in node ? node.$el : node);
  })()`,
    { plugins: ['typescript'] },
  );
  const key = site.hoist(site.body.scope.generateUid('bindRoot'), binder);
  return t.callExpression(t.identifier(key), [value]);
}
