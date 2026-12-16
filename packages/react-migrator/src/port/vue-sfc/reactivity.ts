// React hooks as Vue's reactivity: a state is one `shallowRef` written through `.value`
import type { Expression } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { apiCall, importedType } from '../codegen.ts';
import { VUE_API, VUE_RUNTIME } from './hooks.ts';
import type { IReactivity, IVueApi } from './hooks.ts';

const VALUE = 'value';

// What derives from a state is a `computed`
export function vueReactivity(apis: Set<IVueApi>): IReactivity {
  const computedOf = (getter: Expression): Expression =>
    apiCall<IVueApi>(apis, VUE_API.computed, [getter]);
  const read = (holder: Expression): Expression =>
    t.memberExpression(holder, t.identifier(VALUE));
  return {
    read,
    local: read,
    state: ({ value, setter, start }, call) => {
      const init = apiCall<IVueApi>(apis, VUE_API.shallowRef, start);
      init.typeParameters = call.typeParameters ?? null;
      return { id: t.identifier(value), init, setter };
    },
    derive: computedOf,
    box: computedOf,
    hasContextConsumer: true,
    isChildrenProp: false,
    hasChildReads: true,
    hostAdapter: '@symbiote-native/vue',
    derivedType: type => {
      apis.add(VUE_API.computedRef);
      return t.tsTypeReference(
        t.identifier(VUE_API.computedRef),
        t.tsTypeParameterInstantiation([type]),
      );
    },
    elementType: () => {
      apis.add(VUE_API.vnode);
      return t.tsTypeReference(t.identifier(VUE_API.vnode));
    },
    childType: () => {
      apis.add(VUE_API.vnodeChild);
      return t.tsTypeReference(t.identifier(VUE_API.vnodeChild));
    },
    componentType: props => importedType(VUE_RUNTIME, VUE_API.component, props),
    valueType: derived =>
      t.tsIndexedAccessType(derived, t.tsLiteralType(t.stringLiteral(VALUE))),
  };
}
