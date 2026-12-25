import type { Program } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

export function bridgeHostInstanceProgram(program: Program): void {
  let found = false;
  for (const path of program.body) {
    if (
      !t.isExportNamedDeclaration(path) ||
      !t.isFunctionDeclaration(path.declaration)
    )
      continue;
    const fn = path.declaration;
    if (!t.isIdentifier(fn.id, { name: 'isHostInstance' })) continue;
    found = true;
    fn.body = t.blockStatement([
      t.returnStatement(
        t.binaryExpression(
          '!==',
          t.callExpression(t.identifier('adapterHostInstance'), [
            t.identifier('instance'),
          ]),
          t.identifier('undefined'),
        ),
      ),
    ]);
  }
  if (found) {
    program.body.unshift(
      t.importDeclaration(
        [
          t.importSpecifier(
            t.identifier('adapterHostInstance'),
            t.identifier('hostInstance'),
          ),
        ],
        t.stringLiteral('@symbiote-native/svelte'),
      ),
    );
  }
}
