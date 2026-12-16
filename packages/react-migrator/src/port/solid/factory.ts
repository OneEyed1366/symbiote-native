// A function that returns a component (a HOC) as one returning a Solid component
import type { NodePath } from '@babel/traverse';
import type { FunctionDeclaration } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { assignedComponent } from '../assigned-component.ts';
import type { IFactoryPrinter } from '../api-run.ts';
import { retypeReact } from '../react-types.ts';
import { factoryComponent, refuseLostRef } from '../vue-sfc/factory.ts';
import { SOLID_REF_NOTE } from './component.ts';
import { rewriteComponentHooks } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import { dropForwardedRef } from '../vue-tsx/component.ts';
import { SOLID_API } from './reactivity.ts';
import type { ISolidApi } from './reactivity.ts';
import { portFactoryComponents } from './factory-components.ts';

// The returned component keeps its JSX and takes the props the wrapper hands it, minus the ref
export function portSolidFactory(
  fn: NodePath<FunctionDeclaration>,
  rules: IHookRules,
  apis: Set<ISolidApi>,
  source?: IFactoryPrinter,
) {
  const wrapper = factoryComponent(fn, rules, argument =>
    assignedComponent(argument, fn),
  );
  const { returned, inner, props, refName, body } = wrapper;
  inner.traverse({
    JSXElement: path => refuseLostRef(path.node, refName, props?.name ?? null),
  });
  const isPrinted = source && portFactoryComponents(fn, wrapper, rules, source);
  if (!isPrinted) {
    inner.traverse({ JSXAttribute: path => dropForwardedRef(path, refName) });
    rewriteComponentHooks(body, rules);
    returned.replaceWith(
      t.arrowFunctionExpression(props === undefined ? [] : [props], body.node),
    );
  }
  retypeReact(fn, rules.react, () => {
    apis.add(SOLID_API.component);
    return SOLID_API.component;
  });
  return refName === null ? [] : [SOLID_REF_NOTE];
}
