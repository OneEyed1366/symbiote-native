// Props of a non-host component (`ComponentProps<typeof X>`), in the target's own component types
import { readFileSync } from 'node:fs';
import type { NodePath } from '@babel/traverse';
import type {
  Node,
  TSType,
  TSTypeParameterInstantiation,
  TSTypeQuery,
  TSTypeReference,
} from '@babel/types';
import { babelTypes as t, parseSource, traverse } from '../source-graph.ts';
import { isAnimatedScrollView } from './animated-scroll-types.ts';
import { importedType } from './codegen.ts';
import { COMPONENT_BASES } from './class-components.ts';
import { isHostArgument } from './host-ref-types.ts';
import {
  NAMESPACE,
  reactBindings,
  reactCallName,
  reactImportOf,
  REACT_MODULE,
} from './react-shapes.ts';
import type { IReactBindings } from './react-shapes.ts';
import { PROPS_OF } from './react-type-names.ts';
import { resolveValue } from './angular/prop-names-typeof.ts';

const TARGET = 'TargetQuery';
const BASE_COMPONENTS = new Set<string>(COMPONENT_BASES);

const CtorProps =
  '(ConstructorParameters<TargetQuery> extends [infer P, ...any[]] ? P : Record<string, unknown>)';
const IsCtor = 'TargetQuery extends abstract new (...args: any[]) => any';

// Kept classes take props in their constructor; other components follow the target's own contract
const PROPS_BY_ADAPTER: Readonly<Record<string, string>> = {
  '@symbiote-native/svelte': `type Props = ${IsCtor} ? ${CtorProps} : import('svelte').ComponentProps<Extract<TargetQuery, import('svelte').Component<any, any>>>;`,
  '@symbiote-native/solid': `type Props = ${IsCtor} ? ${CtorProps} : (Parameters<Extract<TargetQuery, (...args: any[]) => any>> extends [infer F, ...any[]] ? F : Record<string, unknown>);`,
  '@symbiote-native/angular': `type Props = ${IsCtor} ? (InstanceType<TargetQuery> extends { forwardedProps: () => infer V } ? NonNullable<V> : ${CtorProps}) : Record<string, unknown>;`,
};
const VUE_PROPS_TYPE = `type Props = ${IsCtor} ? ${CtorProps} : Record<string, unknown>;`;

function componentPropsOfTarget(
  query: TSTypeQuery,
  hostAdapter: string,
): TSType {
  const template = PROPS_BY_ADAPTER[hostAdapter] ?? VUE_PROPS_TYPE;
  const [statement] = parseSource(template, 'component-props-twin.ts').program
    .body;
  if (!t.isTSTypeAliasDeclaration(statement)) return query;
  const ast = t.file(
    t.program([
      t.tsTypeAliasDeclaration(
        t.identifier('Props'),
        null,
        t.cloneNode(statement.typeAnnotation, true),
      ),
    ]),
  );
  traverse(ast, {
    TSTypeReference(path) {
      if (t.isIdentifier(path.node.typeName, { name: TARGET })) {
        path.replaceWith(t.cloneNode(query, true));
        path.skip();
      }
    },
  });
  const built = ast.program.body[0];
  return t.isTSTypeAliasDeclaration(built) ? built.typeAnnotation : query;
}

// Angular lists plain function props and rewrites known factory wrappers itself
function angularOwnsComponentProps(
  site: NodePath<TSTypeReference>,
  file: string | undefined,
  name: string,
): boolean {
  const programPath = site.scope.getProgramParent().path;
  if (file === undefined || !programPath.isProgram()) return false;
  const cache = new Map<string, ReturnType<typeof parseSource>>();
  const target = resolveValue(name, {
    file,
    readFile: path => {
      const cached = cache.get(path);
      if (cached) return cached;
      const parsed = parseSource(readFileSync(path, 'utf8'), path);
      cache.set(path, parsed);
      return parsed;
    },
    visited: new Set(),
    exportedOnly: false,
  });
  if (!target) return false;
  if (target.kind === 'fn') return true;
  const hook = reactCallName(target.node, reactBindings(programPath, true));
  return hook !== 'memo' && hook !== 'forwardRef';
}

export function propsOfTarget(
  params: TSTypeParameterInstantiation | null | undefined,
  hostAdapter: string,
  site: NodePath<TSTypeReference>,
  file?: string,
): TSType | null {
  const [query] = params?.params ?? [];
  if (!t.isTSTypeQuery(query)) return null;
  if (isAnimatedScrollView(site, query.exprName))
    return importedType(REACT_MODULE, PROPS_OF, query);
  if (!t.isIdentifier(query.exprName)) return null;
  const program = site.scope.getProgramParent().path.node;
  if (!t.isProgram(program) || isHostArgument(query, program)) return null;
  if (
    hostAdapter === '@symbiote-native/angular' &&
    angularOwnsComponentProps(site, file, query.exprName.name)
  )
    return null;
  return t.tsParenthesizedType(componentPropsOfTarget(query, hostAdapter));
}

// `typeof React.Component<P>` / `typeof React.PureComponent<P>` names a component taking `P`
export function retypeComponentClassQueries(
  scope: NodePath<Node>,
  react: IReactBindings,
  componentType?: (props: TSType) => TSType,
): void {
  if (!componentType) return;
  scope.traverse({
    TSTypeQuery(path) {
      const exprName = path.node.exprName;
      if (!t.isTSQualifiedName(exprName)) return;
      const left = exprName.left;
      const right = exprName.right;
      if (!t.isIdentifier(left) || !t.isIdentifier(right)) return;
      if (!BASE_COMPONENTS.has(right.name)) return;
      if (reactImportOf(path, left.name, react) !== NAMESPACE) return;
      const props = path.node.typeParameters?.params[0];
      if (!props || !t.isTSType(props)) return;
      path.replaceWith(componentType(t.cloneNode(props, true)));
    },
  });
}
