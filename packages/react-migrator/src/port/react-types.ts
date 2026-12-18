// React's component types as a framework's own: it takes no ref, so React's ref wrappers fall away
import type { NodePath } from '@babel/traverse';
import type {
  FunctionDeclaration,
  Identifier,
  Program,
  TSType,
  TSTypeParameterInstantiation,
  TSTypeReference,
} from '@babel/types';
import { babelTypes as t, importedNameOf } from '../source-graph.ts';
import {
  dropLooseChildCasts,
  isReactChildrenToArray,
} from './children-calls.ts';
import { extendsReactComponent } from './class-components.ts';
import { importedType, optionalPropType } from './codegen.ts';
import { refuse } from './ledger.ts';
import {
  isInnerRef,
  keepNamedTextRef,
  refersToNativeText,
} from './text-refs.ts';
import { importOf } from './native-views.ts';
import { importedTypeName, isLocalTypeReference } from './open-types.ts';
import { holdsKeptClass } from './package-facts.ts';
import {
  NAMESPACE,
  REACT_API,
  REACT_MODULE,
  reactCallName,
  reactImportOf,
  reactTypeName,
} from './react-shapes.ts';
import type { IReactBindings } from './react-shapes.ts';
import { VIEW_NAME_QUERY } from './vue-sfc/chosen-views.ts';
import { PORT_RUNTIME } from './vue-sfc/runtime-names.ts';
import type { IPortRuntime } from './vue-sfc/runtime-names.ts';
import { REACT_NATIVE_MODULE, namedTypes } from './vue-sfc/sfc-imports.ts';

const REACT_TYPE = {
  componentType: 'ComponentType',
  functionComponent: 'FunctionComponent',
  fc: 'FC',
  forwardRefComponent: 'ForwardRefExoticComponent',
  propsWithoutRef: 'PropsWithoutRef',
  ref: 'Ref',
  refAttributes: 'RefAttributes',
  element: 'ReactElement',
  node: 'ReactNode',
  propsWithChildren: 'PropsWithChildren',
} as const;
const COMPONENT_TYPES: ReadonlySet<string> = new Set([
  REACT_TYPE.componentType,
  REACT_TYPE.forwardRefComponent,
  REACT_TYPE.functionComponent,
  REACT_TYPE.fc,
]);

// React's two names for what a ref holds
const REF_TYPES = ['ElementRef', 'ComponentRef'] as const;
const HOST_REF_TYPES: ReadonlySet<string> = new Set<(typeof REF_TYPES)[number]>(
  REF_TYPES,
);
const TEXT_REF_TYPES: ReadonlySet<string> = new Set([
  REACT_TYPE.ref,
  REACT_TYPE.refAttributes,
]);
const HOST_COMPONENT = 'HostComponent';

// Modules deep in react-native whose types its root exports too, where a port finds its twins
const DEEP_TYPES: ReadonlySet<string> = new Set([
  'react-native/Libraries/Types/CoreEventTypes',
  'react-native/Libraries/Components/View/ViewPropTypes',
]);

export function rootNativeTypes(program: NodePath<Program>): void {
  for (const statement of program.node.body) {
    if (
      !t.isImportDeclaration(statement) ||
      !DEEP_TYPES.has(statement.source.value)
    )
      continue;
    statement.source = t.stringLiteral(REACT_NATIVE_MODULE);
  }
}

// The framework's component type; asking for its name notes the import it needs
export type IComponentTypeName = () => string;

export { reactTypeName };

// The name a type has in React, however it is spelled: `JSX.Element` is a `ReactElement`
function drawnName(reference: TSTypeReference, react: IReactBindings): string {
  const { typeName } = reference;
  if (t.isIdentifier(typeName)) return react.get(typeName.name) ?? '';
  const isElement =
    t.isIdentifier(typeName.left) &&
    react.get(typeName.left.name) === 'JSX' &&
    typeName.right.name === 'Element';
  return isElement
    ? REACT_TYPE.element
    : (reactTypeName(reference, react) ?? '');
}

function twinOf(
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

// A native tag lowered to a view-name string still hands its caller a host node
export function retypeReactHostRefs(
  program: NodePath<Program>,
  locals: ReadonlySet<string>,
  react: IReactBindings,
  adapter: string,
): void {
  program.traverse({
    TSTypeParameterInstantiation(path) {
      const owner = path.parentPath;
      if (owner.isTSTypeReference()) {
        if (!TEXT_REF_TYPES.has(importedTypeName(owner, REACT_MODULE) ?? ''))
          return;
      } else {
        if (
          !owner.isCallExpression() ||
          reactCallName(owner.node, react) !== REACT_API.forwardRef
        )
          return;
        const { callee } = owner.node;
        const local = t.isMemberExpression(callee) ? callee.object : callee;
        if (
          !t.isIdentifier(local) ||
          reactImportOf(owner, local.name, react) === undefined
        )
          return;
      }
      if (refersToNativeText(path, path.node))
        path.node.params[0] = hostNodeType(adapter);
    },
    TSTypeReference(path) {
      if (isLocalTypeReference(path.get('typeName'))) return;
      if (!HOST_REF_TYPES.has(drawnName(path.node, react))) return;
      const [argument] = path.node.typeParameters?.params ?? [];
      if (argument === undefined) return;
      const query = t.isTSTypeQuery(argument) ? argument.exprName : null;
      const local = t.isIdentifier(query) ? query.name : null;
      if (
        local !== null &&
        path.scope.getBinding(local)?.scope !== program.scope
      )
        return;
      const isLoweredView = local !== null && locals.has(local);
      if (isLoweredView || isHostArgument(argument, program.node))
        path.replaceWith(hostNodeType(adapter));
    },
    TSTypeQuery(path) {
      if (path.node.extra?.[VIEW_NAME_QUERY] === true) return;
      const { exprName } = path.node;
      if (!t.isIdentifier(exprName) || !locals.has(exprName.name)) return;
      const binding = path.scope.getBinding(exprName.name);
      if (binding?.scope !== program.scope) return;
      const declaration = binding.path.parentPath?.node;
      if (!t.isImportDeclaration(declaration)) return;
      const specifier = binding.path.node;
      const exported = t.isImportSpecifier(specifier)
        ? importedNameOf(specifier)
        : 'default';
      path.node.exprName = t.tsImportType(
        t.cloneNode(declaration.source),
        t.identifier(exported),
      );
    },
  });
}

// The engine node, under the name each adapter exports it as
export const hostNodeType = (adapter: string): TSType =>
  importedType(adapter, 'IHostInstance');

export function refPropsType(refType: TSType) {
  return optionalPropType('ref', refType);
}

type ITwins = {
  elementType: () => TSType;
  childType?: () => TSType;
  componentType?: (props: TSType) => TSType;
  hostRefType?: (host: TSType) => TSType;
  hostAdapter: string;
  isChildrenTyped: boolean;
  hasChildRegistry?: boolean;
  hasTypedElements?: boolean;
};

type ITwinOf = (
  params: TSTypeParameterInstantiation | null | undefined,
  twins: ITwins,
  site: NodePath<TSTypeReference>,
) => TSType | null;

function childTypeOf(twins: ITwins, site?: NodePath<TSTypeReference>): TSType {
  const type = (twins.childType ?? twins.elementType)();
  const member = site?.parentPath.parentPath;
  const isOptional = !site || member?.isTSPropertySignature({ optional: true });
  if (!isOptional || !t.isTSUnionType(type)) return type;
  const present = type.types.filter(part => !t.isTSUndefinedKeyword(part));
  return present.length === 1 ? present[0] : type;
}

// A target whose children are read keeps the props an element is typed with: `{ props: P }`
const propsElementTwin: ITwinOf = (params, twins) => {
  const [own] = params?.params ?? [];
  if (own === undefined || !twins.hasTypedElements) return twins.elementType();
  return t.tsTypeLiteral([
    t.tsPropertySignature(t.identifier('props'), t.tsTypeAnnotation(own)),
  ]);
};

// React types of what is drawn, each as the target spells it; null leaves the type as written
const DRAWN_TWINS: ReadonlyMap<string, ITwinOf> = new Map<string, ITwinOf>([
  [REACT_TYPE.element, propsElementTwin],
  [REACT_TYPE.node, (_, twins, site) => childTypeOf(twins, site)],
  [
    REACT_TYPE.refAttributes,
    (params, twins, site) => {
      if (!twins.hostRefType || !refersToNativeText(site, params)) {
        return refuse(
          'React RefAttributes in a module type has no target ref contract',
        );
      }
      return refPropsType(twins.hostRefType(hostNodeType(twins.hostAdapter)));
    },
  ],
  [
    REACT_TYPE.ref,
    (params, twins, site) => {
      if (
        (!twins.hostRefType && !isInnerRef(site)) ||
        !refersToNativeText(site, params)
      )
        return null;
      const args = t.tsTypeParameterInstantiation([
        hostNodeType(twins.hostAdapter),
      ]);
      return t.tsTypeReference(t.cloneNode(site.node.typeName), args);
    },
  ],
  ...[...COMPONENT_TYPES].map((name): [string, ITwinOf] => [
    name,
    (params, { componentType }) =>
      componentType?.(params?.params[0] ?? t.tsTypeLiteral([])) ?? null,
  ]),
  [
    REACT_TYPE.propsWithChildren,
    (params, twins) => {
      // Where `children` is a slot, `PropsWithChildren<P>` is P alone
      const own = params?.params[0] ?? t.tsTypeLiteral([]);
      if (!twins.isChildrenTyped) return own;
      const type = t.tsTypeAnnotation(childTypeOf(twins));
      const member = t.tsPropertySignature(t.identifier('children'), type);
      const children = t.tsTypeLiteral([{ ...member, optional: true }]);
      return t.tsIntersectionType([own, children]);
    },
  ],
]);

// Codegen reads only files of this name, so what is imported from one is a native view
const SPEC_SOURCE = /NativeComponent(\.[jt]sx?)?$/;

// What a native view's ref is typed by: `HostComponent<P>`, its alias, `typeof` a view, a union
function isHostArgument(type: TSType, program: Program): boolean {
  if (t.isTSUnionType(type))
    return type.types.every(each => isHostArgument(each, program));
  if (t.isTSTypeQuery(type)) {
    const view = t.isIdentifier(type.exprName) ? type.exprName.name : '';
    return SPEC_SOURCE.test(importOf(program.body, view)?.source.value ?? '');
  }
  if (!t.isTSTypeReference(type) || !t.isIdentifier(type.typeName))
    return false;
  const { name } = type.typeName;
  if (name === HOST_COMPONENT) return true;
  const alias = program.body
    .map(each => (t.isExportNamedDeclaration(each) ? each.declaration : each))
    .find(each => t.isTSTypeAliasDeclaration(each) && each.id.name === name);
  return (
    t.isTSTypeAliasDeclaration(alias) &&
    isHostArgument(alias.typeAnnotation, program)
  );
}

// React's types of plain data, which describe a port as well as they did the source
const DATA = ['CSSProperties', 'Ref', 'RefObject', 'MutableRefObject'] as const;
const DATA_TYPES: ReadonlySet<string> = new Set<(typeof DATA)[number]>(DATA);
export const PROPS_OF = 'ComponentProps';

// Whether this name of `react` stands for such a type: a native view's props count as data too
export function isDataType(
  path: NodePath<Identifier>,
  imported: string,
  program: Program,
): boolean {
  const qualified = path.parentPath.isTSQualifiedName()
    ? path.parentPath
    : null;
  const name =
    imported === NAMESPACE ? (qualified?.node.right.name ?? '') : imported;
  const reference = (qualified ?? path).parentPath?.node;
  if (!t.isTSTypeReference(reference)) return false;
  if (DATA_TYPES.has(name)) return true;
  const [argument] = reference.typeParameters?.params ?? [];
  return (
    name === PROPS_OF &&
    argument !== undefined &&
    isHostArgument(argument, program)
  );
}

// `declare class` only names a type for a ref: it loses React's base and keeps its props
function dropAmbientBase(path: NodePath, react: IReactBindings): void {
  if (!path.isClassDeclaration() || !path.node.declare) return;
  const { superClass, superTypeParameters, body } = path.node;
  if (!extendsReactComponent(superClass, react)) return;
  const [props] = superTypeParameters?.params ?? [];
  path.node.superClass = null;
  path.node.superTypeParameters = null;
  if (!t.isTSType(props)) return;
  body.body.push(
    t.classProperty(t.identifier('props'), null, t.tsTypeAnnotation(props)),
  );
}

// Solid spells the type `JSX.Element` too, so only React's import of the name goes: kept apart
// from the visitor, as a replacement of like with like would be visited forever
function takeTwin(path: NodePath<TSTypeReference>, twin: TSType): void {
  if (!t.isNodesEquivalent(twin, path.node)) {
    path.replaceWith(twin);
    return;
  }
  const specifier = path.scope.getBinding('JSX')?.path;
  const declaration = specifier?.parentPath;
  specifier?.remove();
  if (
    declaration?.isImportDeclaration() &&
    declaration.node.specifiers.length === 0
  ) {
    declaration.remove();
  }
}

// Every type that names a React element or a native view's node is the target's own type
// `react` holds every import of the module, type imports too
export function retypeElements(
  scope: NodePath,
  react: IReactBindings,
  twins: ITwins,
): void {
  const { node: program } = scope.scope.getProgramParent().path;
  // A traversal visits what is under `scope`, and the class may be the statement itself
  dropAmbientBase(scope, react);
  scope.traverse({
    ClassDeclaration: path => dropAmbientBase(path, react),
    TSIntersectionType(path) {
      if (!twins.hostRefType) keepNamedTextRef(path);
    },
    // A member typed `typeof Spec` takes another native component. A React one cannot run
    // outside React, so the override is a view name
    TSPropertySignature({ node }) {
      const type = node.typeAnnotation?.typeAnnotation;
      if (!type || !t.isProgram(program)) return;
      const members = t.isTSUnionType(type) ? type.types : [type];
      const isOverride = members.some(
        each => t.isTSTypeQuery(each) && isHostArgument(each, program),
      );
      if (isOverride)
        node.typeAnnotation = t.tsTypeAnnotation(t.tsStringKeyword());
    },
    TSTypeReference(path) {
      if (isLocalTypeReference(path.get('typeName'))) return;
      const { typeName, typeParameters } = path.node;
      // `ElementRef<HostComponent<P>>` is what a native view's ref holds, React imported or not
      const bare = t.isTSQualifiedName(typeName) ? typeName.right : typeName;
      const [argument] = typeParameters?.params ?? [];
      const isOfHost =
        argument !== undefined &&
        t.isProgram(program) &&
        isHostArgument(argument, program);
      if (isOfHost && t.isIdentifier(bare) && HOST_REF_TYPES.has(bare.name)) {
        path.replaceWith(hostNodeType(twins.hostAdapter));
        return;
      }
      // The registry reads the original element type to recover its props
      if (
        twins.hasChildRegistry &&
        isReactChildrenToArray(path.parentPath.parentPath, react)
      )
        return;
      const twin = DRAWN_TWINS.get(drawnName(path.node, react))?.(
        typeParameters,
        twins,
        path,
      );
      if (twin) takeTwin(path, twin);
    },
  });
}

const CHILD_APIS = [
  PORT_RUNTIME.children,
  PORT_RUNTIME.cloneElement,
  PORT_RUNTIME.isValidElement,
] as const;

type IChildReadsRun = {
  react: IReactBindings;
  runtime: Set<IPortRuntime>;
  reactivity: { hasChildReads?: boolean; hasChildRegistry?: boolean };
};

// `Children.x` and `cloneElement` become the port's own, which read the elements of a slot
export function lowerChildReads(
  statement: NodePath,
  run: IChildReadsRun,
): void {
  if (!run.reactivity.hasChildReads) return;
  const taken = (path: NodePath, imported: string | undefined): void => {
    const api = CHILD_APIS.find(each => each === imported);
    if (api === undefined) return;
    run.runtime.add(api);
    path.replaceWith(t.identifier(api));
    // The port's own take no type arguments, so `Children.toArray<T>(x)` loses its `<T>`
    const callee = path.parentPath?.isMemberExpression()
      ? path.parentPath
      : path;
    const call = callee.parentPath?.node;
    if (t.isCallExpression(call) && call.callee === callee.node)
      call.typeParameters = null;
    path.skip();
  };
  statement.traverse({
    MemberExpression(path) {
      const { object, property } = path.node;
      if (!t.isIdentifier(object) || !t.isIdentifier(property)) return;
      if (reactImportOf(path, object.name, run.react) === NAMESPACE)
        taken(path, property.name);
    },
    CallExpression(path) {
      if (!run.reactivity.hasChildRegistry)
        dropLooseChildCasts(path, run.react);
      if (
        run.reactivity.hasChildRegistry &&
        isReactChildrenToArray(path, run.react)
      )
        path.skip();
    },
    Identifier(path) {
      if (path.isReferencedIdentifier())
        taken(path, reactImportOf(path, path.node.name, run.react));
    },
  });
}

type IChildrenTyping = {
  file: string;
  reactivity: { isChildrenProp: boolean };
};

// Whether `children` stays in a props type: a kept class reads it as data off `this.props`
export const isChildrenTyped = ({
  file,
  reactivity,
}: IChildrenTyping): boolean =>
  reactivity.isChildrenProp || holdsKeptClass(file);

// A host component's alias that only typed a ref is left with no use, which tsc reports
export function dropHostAliases(program: NodePath<Program>): void {
  const used = namedTypes(program.node);
  for (const statement of program.get('body')) {
    const { node } = statement;
    if (!t.isTSTypeAliasDeclaration(node) || used.has(node.id.name)) continue;
    if (isHostArgument(node.typeAnnotation, program.node)) statement.remove();
  }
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
        if (name !== null)
          path.replaceWith(twinOf(path.node, name, componentType));
      },
    },
  });
}
