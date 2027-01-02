// Kept apart so react-types.ts stays under the file limit: React type-name matching and twins
import type { NodePath } from '@babel/traverse';
import type { TSType, TSTypeReference } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { refuse } from './ledger.ts';
import {
  type IReactBindings,
  NAMESPACE,
  reactTypeName,
} from './react-shapes.ts';

export const REACT_TYPE = {
  componentType: 'ComponentType',
  functionComponent: 'FunctionComponent',
  fc: 'FC',
  forwardRefComponent: 'ForwardRefExoticComponent',
  propsWithoutRef: 'PropsWithoutRef',
  ref: 'Ref',
  refAttributes: 'RefAttributes',
  contextType: 'ContextType',
  element: 'ReactElement',
  node: 'ReactNode',
  propsWithChildren: 'PropsWithChildren',
} as const;

export const COMPONENT_TYPES: ReadonlySet<string> = new Set([
  REACT_TYPE.componentType,
  REACT_TYPE.forwardRefComponent,
  REACT_TYPE.functionComponent,
  REACT_TYPE.fc,
]);

// The framework's component type; asking for its name notes the import it needs
export type IComponentTypeName = () => string;

export const PROPS_OF = 'ComponentProps';

const REACT_GLOBAL = 'React';
const JSX_NAMESPACE = 'JSX';
const JSX_ELEMENT = 'Element';

function isReactJsxElement(
  typeName: TSTypeReference['typeName'],
  react: IReactBindings,
  site: NodePath,
): boolean {
  if (!t.isTSQualifiedName(typeName) || !t.isTSQualifiedName(typeName.left))
    return false;
  if (!t.isIdentifier(typeName.left.left)) return false;
  if (
    typeName.left.right.name !== JSX_NAMESPACE ||
    typeName.right.name !== JSX_ELEMENT
  )
    return false;
  const root = typeName.left.left.name;
  return (
    react.get(root) === NAMESPACE ||
    (root === REACT_GLOBAL && !site.scope.hasBinding(REACT_GLOBAL))
  );
}

// The name a type has in React, however it is spelled: `JSX.Element` / `React.JSX.Element`
// is a `ReactElement`, and unshadowed global `React.*` matches ambient `@types/react` references
export function drawnName(
  reference: TSTypeReference,
  react: IReactBindings,
  site: NodePath,
): string {
  const { typeName } = reference;
  if (t.isIdentifier(typeName)) return react.get(typeName.name) ?? '';
  if (isReactJsxElement(typeName, react, site)) return REACT_TYPE.element;
  if (!t.isIdentifier(typeName.left))
    return reactTypeName(reference, react) ?? '';
  const isElement =
    react.get(typeName.left.name) === JSX_NAMESPACE &&
    typeName.right.name === JSX_ELEMENT;
  if (isElement) return REACT_TYPE.element;
  const imported = reactTypeName(reference, react);
  if (imported !== null) return imported;
  const isAmbientReact =
    typeName.left.name === REACT_GLOBAL && !site.scope.hasBinding(REACT_GLOBAL);
  if (isAmbientReact) return typeName.right.name;
  return '';
}

// The single type argument of a React type named in `names`, if there is exactly one
export function drawnTypeArgument(
  type: TSType | undefined,
  react: IReactBindings,
  site: NodePath,
  names: ReadonlySet<string>,
): TSType | null {
  if (!type || !t.isTSTypeReference(type)) return null;
  if (type.typeParameters?.params.length !== 1) return null;
  if (!names.has(drawnName(type, react, site))) return null;
  return type.typeParameters.params[0];
}

export function twinOf(
  reference: TSTypeReference,
  name: string,
  componentType: IComponentTypeName,
): TSType {
  const [argument] = reference.typeParameters?.params ?? [];
  if (name === REACT_TYPE.refAttributes) return t.tsTypeLiteral([]);
  if (name === REACT_TYPE.propsWithoutRef && argument !== undefined)
    return argument;
  if (!COMPONENT_TYPES.has(name))
    return refuse(`React type ${name} has no twin`);
  const typeArguments =
    argument === undefined ? null : t.tsTypeParameterInstantiation([argument]);
  return t.tsTypeReference(t.identifier(componentType()), typeArguments);
}
