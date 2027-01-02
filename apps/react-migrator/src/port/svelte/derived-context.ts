import type { Expression } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { KEEP_RETURN_TYPE } from '../codegen.ts';
import { blockDerivedConditional } from '../derived-conditional.ts';

export function preserveDerivedContext(
  getter: Expression,
  keepReturnType = false,
): void {
  if (
    t.isArrowFunctionExpression(getter) &&
    t.isTSTypeAnnotation(getter.returnType) &&
    t.isExpression(getter.body)
  ) {
    if (keepReturnType) {
      getter.returnType.extra = {
        ...getter.returnType.extra,
        [KEEP_RETURN_TYPE]: true,
      };
    }
    if (keepReturnType && t.isConditionalExpression(getter.body)) {
      blockDerivedConditional(getter);
    } else {
      getter.body = t.tsSatisfiesExpression(
        getter.body,
        t.cloneNode(getter.returnType.typeAnnotation, true),
      );
    }
  }
}
