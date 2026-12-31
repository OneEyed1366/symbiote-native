import type { NodePath } from '@babel/traverse';
import type {
  Function as IFunction,
  Statement,
  TSMappedType,
  TSType,
} from '@babel/types';
import { babelTypes as t, someNode } from '../../source-graph.ts';

export const VUE_ADAPTER_MODULE = '@symbiote-native/vue';
const OMIT_TYPE = 'Omit';
const MAPPED_PARAM = 'P';

export function adapterTypeLocals(
  body: readonly Statement[],
  adapterModule: string,
): ReadonlySet<string> {
  const locals = new Set<string>();
  for (const statement of body) {
    if (
      !t.isImportDeclaration(statement) ||
      statement.source.value !== adapterModule
    )
      continue;
    for (const specifier of statement.specifiers)
      locals.add(specifier.local.name);
  }
  return locals;
}

function omitAsMapped(source: TSType, keys: TSType): TSMappedType {
  const remap = t.tsConditionalType(
    t.tsTypeReference(t.identifier(MAPPED_PARAM)),
    t.cloneNode(keys, true),
    t.tsNeverKeyword(),
    t.tsTypeReference(t.identifier(MAPPED_PARAM)),
  );
  const param = {
    type: 'TSTypeParameter' as const,
    name: MAPPED_PARAM,
    constraint: t.tsTypeOperator(t.cloneNode(source, true), 'keyof'),
  };
  return t.tsMappedType(
    param,
    t.tsIndexedAccessType(
      t.cloneNode(source, true),
      t.tsTypeReference(t.identifier(MAPPED_PARAM)),
    ),
    remap,
  );
}

export function expandAdapterOmit(
  type: TSType,
  names: ReadonlySet<string>,
): TSType {
  if (
    !t.isTSTypeReference(type) ||
    !t.isIdentifier(type.typeName, { name: OMIT_TYPE })
  )
    return type;
  const params = type.typeParameters?.params;
  if (!params || params.length !== 2) return type;
  const containsAdapter = someNode(
    params[0],
    node =>
      t.isTSTypeReference(node) &&
      t.isIdentifier(node.typeName) &&
      names.has(node.typeName.name),
  );
  return containsAdapter ? omitAsMapped(params[0], params[1]) : type;
}

// Vue twin props carry an index signature, which TS's Pick-based Omit collapses named keys into.
// Other targets list `Omit` directly and cannot list a key-remap mapped type
export function expandAdapterOmits(
  fn: NodePath<IFunction>,
  adapterModule: string,
): void {
  if (adapterModule !== VUE_ADAPTER_MODULE) return;
  const program = fn.scope.getProgramParent();
  if (!program || !program.path.isProgram() || fn.scope.getBinding(OMIT_TYPE))
    return;
  const names = adapterTypeLocals(program.path.node.body, adapterModule);
  if (names.size === 0) return;
  fn.traverse({
    TSTypeReference: {
      exit(path) {
        const replaced = expandAdapterOmit(path.node, names);
        if (replaced !== path.node) path.replaceWith(replaced);
      },
    },
  });
}
