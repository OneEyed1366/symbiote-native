import type { CallExpression } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { optionalPropType } from '../codegen.ts';
import { isScrollHost } from '../shared-runtime/ported-component.ts';
import { PORT_TARGET } from '../targets.ts';
import { relativeSpecifier } from '../vue-sfc/sfc-imports.ts';
import type { IPackageState } from '../vue-sfc/sfc-imports.ts';

export function projectScrollFactory(
  call: CallExpression,
  tag: string,
  file: string,
  state: IPackageState,
): void {
  if (state.target !== PORT_TARGET.svelte || !isScrollHost(tag)) return;
  const params = call.typeParameters;
  if (!t.isTSTypeParameterInstantiation(params)) return;
  const index = params.params.length - 1;
  const original = params.params[index];
  if (!original || !t.isTSType(original)) return;
  const key = t.tsLiteralType(t.stringLiteral('refreshControl'));
  const withoutRefresh = t.tsTypeReference(
    t.identifier('Omit'),
    t.tsTypeParameterInstantiation([t.cloneNode(original), t.cloneNode(key)]),
  );
  const path = relativeSpecifier(
    state.outPathOf(file),
    'ported-component.ts',
  ).replace(/\.ts$/, '');
  const drawn = t.tsImportType(t.stringLiteral(path), t.identifier('IDrawn'));
  const existing = t.tsIndexedAccessType(t.cloneNode(original), key);
  params.params[index] = t.tsIntersectionType([
    withoutRefresh,
    optionalPropType('refreshControl', t.tsUnionType([existing, drawn])),
  ]);
}
