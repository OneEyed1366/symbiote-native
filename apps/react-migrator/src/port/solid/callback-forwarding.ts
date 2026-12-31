import type { Expression } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { apiCall } from '../codegen.ts';
import { takeCallbackForwarding } from '../vue-sfc/callback-forwarding.ts';
import type { IForwardingSite } from '../vue-sfc/callback-forwarding.ts';
import { rootHostRef } from '../vue-sfc/forwarded-ref.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';
import { SOLID_API } from './reactivity.ts';
import type { ISolidApi } from './reactivity.ts';

export function forwardCallback(
  site: IForwardingSite,
  input: ITsxComponentInput,
  apis: Set<ISolidApi>,
  forwarded: () => Expression,
) {
  const attachedRoot = rootHostRef(site.returned, input.tagOf);
  if (!attachedRoot) return null;
  const callback = takeCallbackForwarding(site, {
    attachedRoot,
    rules: input.rules,
  });
  if (!callback) return null;
  const { argument, statements } = callback;
  const publish = t.optionalCallExpression(forwarded(), [argument], true);
  statements.push(t.expressionStatement(publish));
  const release = t.callExpression(t.identifier(attachedRoot), [
    t.nullLiteral(),
  ]);
  const cleanup = apiCall<ISolidApi>(apis, SOLID_API.onCleanup, [
    t.arrowFunctionExpression([], release),
  ]);
  site.returned.insertBefore(t.expressionStatement(cleanup));
  return t.isTSAsExpression(argument)
    ? argument.typeAnnotation
    : t.tsUnknownKeyword();
}
