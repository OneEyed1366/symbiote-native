// React's component types as a framework's own: it takes no ref, so React's ref wrappers fall away
import type { NodePath } from '@babel/traverse';
import type { FunctionDeclaration, TSType, TSTypeReference } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { refuse } from './ledger.ts';
import { NAMESPACE } from './react-shapes.ts';
import type { IReactBindings } from './react-shapes.ts';

const REACT_TYPE = {
  componentType: 'ComponentType',
  forwardRefComponent: 'ForwardRefExoticComponent',
  propsWithoutRef: 'PropsWithoutRef',
  refAttributes: 'RefAttributes',
} as const;
const COMPONENT_TYPES: ReadonlySet<string> = new Set([REACT_TYPE.componentType, REACT_TYPE.forwardRefComponent]);

// The framework's component type; asking for its name notes the import it needs
export type IComponentTypeName = () => string;

// `React.X<...>` of a namespace import: the X, or null for any other type
function reactTypeName(reference: TSTypeReference, react: IReactBindings): string | null {
  const { typeName } = reference;
  if (!t.isTSQualifiedName(typeName) || !t.isIdentifier(typeName.left)) return null;
  return react.get(typeName.left.name) === NAMESPACE ? typeName.right.name : null;
}

function twinOf(reference: TSTypeReference, name: string, componentType: IComponentTypeName): TSType {
  const [argument] = reference.typeParameters?.params ?? [];
  if (name === REACT_TYPE.refAttributes) return t.tsTypeLiteral([]);
  if (name === REACT_TYPE.propsWithoutRef && argument !== undefined) return argument;
  if (!COMPONENT_TYPES.has(name)) return refuse(`React type ${name} has no twin`);
  const typeArguments = argument === undefined ? null : t.tsTypeParameterInstantiation([argument]);
  return t.tsTypeReference(t.identifier(componentType()), typeArguments);
}

export function retypeReact(
  fn: NodePath<FunctionDeclaration>,
  react: IReactBindings,
  componentType: IComponentTypeName,
): void {
  fn.traverse({
    TSTypeReference: {
      exit(path) {
        const name = reactTypeName(path.node, react);
        if (name !== null) path.replaceWith(twinOf(path.node, name, componentType));
      },
    },
  });
}
