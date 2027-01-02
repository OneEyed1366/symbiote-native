// React's component types as a framework's own: it takes no ref, so React's ref wrappers fall away
import type { Binding, NodePath } from '@babel/traverse';
import type {
  CallExpression,
  Expression,
  File,
  FunctionDeclaration,
  Identifier,
  Program,
  Statement,
  TSType,
  TSTypeParameterInstantiation,
  TSTypeReference,
} from '@babel/types';
import { relativeSpecifier } from './vue-sfc/sfc-imports.ts';
import {
  babelTypes as t,
  createFileReader,
  importedNameOf,
  resolveModule,
} from '../source-graph.ts';
import {
  animatedScrollComponentProps,
  isAnimatedScrollView,
} from './animated-scroll-types.ts';
import {
  dropFragmentGuards,
  dropLooseChildCasts,
  lowerOnlyType,
  isReactChildrenToArray,
} from './children-calls.ts';
import {
  propsOfTarget,
  retypeComponentClassQueries,
} from './component-props-type.ts';
import { extendsReactComponent } from './class-components.ts';
import { importedType, optionalPropType } from './codegen.ts';
import { constrainFactoryProps } from './factory-props.ts';
import {
  castFcPassthroughValue,
  hostNodeType,
  includeHostTarget,
  isHostArgument,
  isHostRef,
  keepFcChildrenParam,
} from './host-ref-types.ts';
import { refuse } from './ledger.ts';
import { isComponentTypeRef, isNativeSpecRef } from './native-element-ref.ts';
import { isNativeImport } from './native-value-imports.ts';
import { isLocalTypeReference } from './open-types.ts';
import { holdsKeptClass } from './package-facts.ts';
import { NAMESPACE, reactImportOf, reactTypeName } from './react-shapes.ts';
import type { IReactBindings } from './react-shapes.ts';
import {
  COMPONENT_TYPES,
  type IComponentTypeName,
  PROPS_OF,
  REACT_TYPE,
  drawnName,
  twinOf,
} from './react-type-names.ts';
import {
  isInnerRef,
  keepNamedTextRef,
  refersToNativeInstance,
  refersToNativeText,
} from './text-refs.ts';
import { PORT_RUNTIME } from './vue-sfc/runtime-names.ts';
import type { IPortRuntime } from './vue-sfc/runtime-names.ts';
import { REACT_NATIVE_MODULE, namedTypes } from './vue-sfc/sfc-imports.ts';

export type { IComponentTypeName };

// The adapter maps these types through their `react-native` root exports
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

export { reactTypeName };

export {
  hostNodeType,
  retypeImportedHostRefs,
  retypeReactHostRefs,
} from './host-ref-types.ts';

export function refPropsType(refType: TSType) {
  return optionalPropType('ref', refType);
}

type ITwins = {
  elementType: () => TSType;
  childType?: () => TSType;
  childSlotType?: () => TSType;
  componentType?: (props: TSType) => TSType;
  componentCastType?: (props: TSType) => TSType;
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
  file?: string,
) => TSType | null;

function childTypeOf(twins: ITwins, site?: NodePath<TSTypeReference>): TSType {
  const member = site?.parentPath.parentPath;
  const isSlotChild =
    !site ||
    (member?.isTSPropertySignature({ optional: true }) &&
      member.parentPath?.isTSTypeLiteral() &&
      t.isIdentifier(member.node.key, { name: 'children' }));
  const slot = isSlotChild ? twins.childSlotType : undefined;
  const type = (slot ?? twins.childType ?? twins.elementType)();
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

const CONTEXT_FACTORY_LIST = ['createContext', 'createContextBridge'] as const;
const CONTEXT_FACTORIES: ReadonlySet<string> = new Set<
  (typeof CONTEXT_FACTORY_LIST)[number]
>(CONTEXT_FACTORY_LIST);

const isContextCall = (
  node: Expression | null | undefined,
): node is CallExpression => {
  if (!t.isCallExpression(node)) return false;
  const { callee } = node;
  if (t.isIdentifier(callee)) return CONTEXT_FACTORIES.has(callee.name);
  if (!t.isMemberExpression(callee) || !t.isIdentifier(callee.property))
    return false;
  return CONTEXT_FACTORIES.has(callee.property.name);
};

type IContextSource = {
  call: CallExpression;
  ast?: File;
  targetFile?: string;
  specifier?: string;
  fromFile?: string;
};

function importedContextCall(
  name: string,
  binding: Binding,
  file?: string,
): IContextSource | null {
  if (file === undefined || !binding.path.isImportSpecifier()) return null;
  const imp = binding.path.parentPath;
  if (!imp?.isImportDeclaration()) return null;
  const { source } = imp.node;
  const targetFile = resolveModule(file, source.value);
  if (targetFile === null) return null;
  const imported = importedNameOf(binding.path.node);
  const ast = createFileReader()(targetFile);
  for (const statement of ast.program.body) {
    const inner = t.isExportNamedDeclaration(statement)
      ? statement.declaration
      : statement;
    if (!t.isVariableDeclaration(inner)) continue;
    for (const d of inner.declarations) {
      if (!t.isIdentifier(d.id, { name: imported })) continue;
      if (isContextCall(d.init))
        return {
          call: d.init,
          ast,
          targetFile,
          specifier: source.value,
          fromFile: file,
        };
    }
  }
  return null;
}

function contextInitializer(
  name: string,
  site: NodePath<TSTypeReference>,
  file?: string,
): IContextSource | null {
  const binding = site.scope.getBinding(name);
  if (!binding) return null;
  if (binding.path.isVariableDeclarator()) {
    const { init } = binding.path.node;
    return isContextCall(init) ? { call: init } : null;
  }
  return importedContextCall(name, binding, file);
}

// Kept apart so `qualifyTypeFromSource` stays flat: one helper per source kind
function importedTypeRef(
  statement: Statement,
  name: string,
  source: IContextSource,
  type: TSTypeReference,
): TSType | null {
  if (!t.isImportDeclaration(statement) || !source.targetFile) return null;
  const match = statement.specifiers.find(
    spec => t.isImportSpecifier(spec) && spec.local.name === name,
  );
  if (!match || !t.isImportSpecifier(match)) return null;
  const resolved = resolveModule(source.targetFile, statement.source.value);
  const spec =
    source.fromFile && resolved
      ? relativeSpecifier(source.fromFile, resolved).replace(/\.[^.]+$/, '')
      : statement.source.value;
  return t.tsImportType(
    t.stringLiteral(spec),
    t.identifier(importedNameOf(match)),
    type.typeParameters ?? undefined,
  );
}

function exportedTypeRef(
  statement: Statement,
  name: string,
  specifier: string,
  type: TSTypeReference,
): TSType | null {
  if (!t.isExportNamedDeclaration(statement)) return null;
  const { declaration: decl } = statement;
  const isNamedType =
    (t.isTSTypeAliasDeclaration(decl) || t.isTSInterfaceDeclaration(decl)) &&
    decl.id.name === name;
  if (!isNamedType) return null;
  return t.tsImportType(
    t.stringLiteral(specifier),
    t.identifier(name),
    type.typeParameters ?? undefined,
  );
}

function qualifyTypeFromSource(
  type: TSType,
  source: IContextSource,
  site: NodePath<TSTypeReference>,
): TSType {
  if (t.isTSUnionType(type)) {
    return t.tsUnionType(
      type.types.map(part => qualifyTypeFromSource(part, source, site)),
    );
  }
  if (!source.ast || !source.specifier) return type;
  if (!t.isTSTypeReference(type) || !t.isIdentifier(type.typeName)) return type;
  const { name } = type.typeName;
  if (site.scope.hasBinding(name)) return type;
  for (const statement of source.ast.program.body) {
    const qualified =
      importedTypeRef(statement, name, source, type) ??
      exportedTypeRef(statement, name, source.specifier, type);
    if (qualified) return qualified;
  }
  return type;
}

const contextValueTwin: ITwinOf = (params, _twins, site, file) => {
  const [arg] = params?.params ?? [];
  if (!t.isTSTypeQuery(arg) || !t.isIdentifier(arg.exprName)) return null;
  const source = contextInitializer(arg.exprName.name, site, file);
  const value = source?.call.typeParameters?.params[0];
  if (!source || !value || !t.isTSType(value)) return null;
  return qualifyTypeFromSource(t.cloneNode(value, true), source, site);
};

export { PROPS_OF };

// React types of what is drawn, each as the target spells it; null leaves the type as written
const DRAWN_TWINS: ReadonlyMap<string, ITwinOf> = new Map<string, ITwinOf>([
  [REACT_TYPE.element, propsElementTwin],
  [REACT_TYPE.contextType, contextValueTwin],
  [REACT_TYPE.node, (_, twins, site) => childTypeOf(twins, site)],
  [
    PROPS_OF,
    (params, twins, site, file) =>
      propsOfTarget(params, twins.hostAdapter, site, file),
  ],
  [
    REACT_TYPE.refAttributes,
    (params, twins, site) => {
      const handle = params?.params[0];
      if (
        t.isTSTypeReference(handle) &&
        isAnimatedScrollView(site, handle.typeName)
      )
        return importedType('react', REACT_TYPE.refAttributes, handle);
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
      const isSvelteView =
        twins.hostAdapter === '@symbiote-native/svelte' &&
        refersToNativeInstance(site, 'View', params);
      const isTextRef =
        (twins.hostRefType || isInnerRef(site)) &&
        refersToNativeText(site, params);
      if (!isSvelteView && !isTextRef) return null;
      const args = t.tsTypeParameterInstantiation([
        hostNodeType(twins.hostAdapter),
      ]);
      return t.tsTypeReference(t.cloneNode(site.node.typeName), args);
    },
  ],
  ...[...COMPONENT_TYPES].map((name): [string, ITwinOf] => [
    name,
    (params, { componentType, componentCastType, hostAdapter }, site) => {
      const props = params?.params[0] ?? t.tsTypeLiteral([]);
      const arg = animatedScrollComponentProps(props, site, hostAdapter);
      const isCast =
        site.parentPath.isTSAsExpression() &&
        site.parentPath.node.typeAnnotation === site.node;
      return (
        (isCast ? componentCastType?.(arg) : undefined) ??
        componentType?.(arg) ??
        null
      );
    },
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

// React's types of plain data, which describe a port as well as they did the source
const DATA = [
  'CSSProperties',
  'Ref',
  'RefObject',
  'MutableRefObject',
  'Component',
  'SyntheticEvent',
] as const;
const DATA_TYPES: ReadonlySet<string> = new Set<(typeof DATA)[number]>(DATA);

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

const NATIVE_CONTROLS = [
  'RefreshControl',
  'ScrollView',
  'Switch',
  'TextInput',
] as const;
type INativeControl = (typeof NATIVE_CONTROLS)[number];

// Keep host ref resolution apart so element type conversion stays readable
function retypeHostRef(
  path: NodePath<TSTypeReference>,
  program: Program,
  react: IReactBindings,
  adapter: string,
): boolean {
  if (
    isComponentTypeRef(path, react) ||
    isNativeSpecRef(path, program, react)
  ) {
    path.replaceWith(hostNodeType(adapter));
    return true;
  }
  const argument = path.node.typeParameters?.params[0];
  let controls: Set<string> | undefined;
  if (t.isTSTypeQuery(argument) && t.isIdentifier(argument.exprName)) {
    const local = argument.exprName.name;
    const matches = (name: INativeControl) =>
      isNativeImport(path.scope, local, name);
    if (NATIVE_CONTROLS.some(matches)) controls = new Set([local]);
  }
  if (!isHostRef(path, program, react, controls)) return false;
  path.replaceWith(hostNodeType(adapter));
  return true;
}

// `react` must include type-only imports to resolve aliases
export function retypeElements(
  scope: NodePath,
  react: IReactBindings,
  twins: ITwins,
  file?: string,
): void {
  const { node: program } = scope.scope.getProgramParent().path;
  // A traversal visits what is under `scope`, and the class may be the statement itself
  retypeComponentClassQueries(scope, react, twins.componentType);
  dropAmbientBase(scope, react);
  scope.traverse({
    ClassDeclaration: path => dropAmbientBase(path, react),
    TSUnionType: path => includeHostTarget(path, twins.hostAdapter),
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
      const { typeParameters } = path.node;
      // Resolve native controls before the generic React type mapping loses their import names
      if (
        t.isProgram(program) &&
        retypeHostRef(path, program, react, twins.hostAdapter)
      )
        return;
      // The registry reads the original element type to recover its props
      if (
        twins.hasChildRegistry &&
        isReactChildrenToArray(path.parentPath.parentPath, react)
      )
        return;
      const name = drawnName(path.node, react, path);
      keepFcChildrenParam(path, name, () => childTypeOf(twins));
      const twin = DRAWN_TWINS.get(name)?.(typeParameters, twins, path, file);
      if (twin) {
        takeTwin(path, twin);
        castFcPassthroughValue(path, name, twins.hostAdapter, twin);
      }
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
  dropFragmentGuards(statement, run.react);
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
      if (run.reactivity.hasChildRegistry) lowerOnlyType(path, run.react);
      else dropLooseChildCasts(path, run.react);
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
  const program = fn.scope.getProgramParent().path.node;
  fn.traverse({
    TSTypeReference: {
      exit(path) {
        const name = reactTypeName(path.node, react);
        if (name === null) return;
        if (t.isProgram(program) && isNativeSpecRef(path, program, react))
          return;
        if (COMPONENT_TYPES.has(name) && path.getFunctionParent() === fn)
          constrainFactoryProps(fn.node, path.node);
        path.replaceWith(twinOf(path.node, name, componentType));
      },
    },
  });
}
