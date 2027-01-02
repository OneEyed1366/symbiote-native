import type { FunctionDeclaration, TSTypeReference } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';

// Vue, Solid and Svelte require object props where React allows an unconstrained `P`
export function constrainFactoryProps(
  fn: FunctionDeclaration,
  component: TSTypeReference,
): void {
  if (!t.isTSTypeParameterDeclaration(fn.typeParameters)) return;
  const props = component.typeParameters?.params[0];
  if (!t.isTSTypeReference(props) || !t.isIdentifier(props.typeName)) return;
  const { name } = props.typeName;
  const generic = fn.typeParameters.params.find(item => item.name === name);
  if (!generic || generic.constraint) return;
  generic.constraint = t.tsObjectKeyword();
  if (t.isTSUnknownKeyword(generic.default))
    generic.default = t.tsObjectKeyword();
}
