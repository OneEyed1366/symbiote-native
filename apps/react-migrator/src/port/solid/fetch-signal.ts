import type { NodePath } from '@babel/traverse';
import type { Program } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

// Solid checks against RN's RequestInit without DOM lib: engine globals' AbortSignal
// and RN's RequestInit disagree, and DOM-only fields like cache fail excess checks
export function lowerSolidFetchSignal(program: NodePath<Program>): void {
  const REQUEST_INIT = 'RequestInit';
  program.traverse({
    CallExpression(path) {
      const { node } = path;
      if (!t.isIdentifier(node.callee, { name: 'fetch' })) return;
      const init = node.arguments[1];
      if (!t.isObjectExpression(init) || t.isTSAsExpression(init)) return;
      const unknownInit = t.tsAsExpression(init, t.tsUnknownKeyword());
      node.arguments[1] = t.tsAsExpression(
        unknownInit,
        t.tsTypeReference(t.identifier(REQUEST_INIT)),
      );
    },
  });
}
