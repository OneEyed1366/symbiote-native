// Kept apart so component-props.ts stays focused on parsing props
import type { NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Function as IFunction,
  Program,
  Statement,
  TSType,
  TSTypeParameter,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import {
  markLocalTypeQueries,
  printCode,
  printModule,
  stripStatementTypes,
} from '../codegen.ts';
import type { ITypeCarrier } from '../codegen.ts';
import { boundName, propsTypeOf } from './component-props.ts';
import type { IProps, IPropsTyping } from './indexed-props.ts';
import { typeCarrier } from './sfc-imports.ts';
import type { ISfcSource } from './sfc-source.ts';

function carriesGenericType(
  node: TSType,
  declaredNames: ReadonlySet<string>,
  collect: ITypeCarrier,
): boolean {
  const names: string[] = [];
  let hasQuery = false;
  t.traverseFast(node, each => {
    if (t.isTSTypeQuery(each)) {
      hasQuery = true;
      return;
    }
    if (!t.isTSTypeReference(each)) return;
    let root = each.typeName;
    while (t.isTSQualifiedName(root)) root = root.left;
    if (t.isIdentifier(root) && !declaredNames.has(root.name)) {
      names.push(root.name);
    }
  });
  return !hasQuery && collect(names);
}

function canKeepGeneric(
  param: TSTypeParameter,
  isTyped: boolean,
  declaredNames: ReadonlySet<string>,
  checkCollect: ITypeCarrier,
): boolean {
  if (
    param.constraint &&
    (!isTyped ||
      !carriesGenericType(param.constraint, declaredNames, checkCollect))
  ) {
    return false;
  }
  const fallback = param.default;
  if (!fallback) return true;
  return (
    (t.isTSBaseType(fallback) && fallback.type.endsWith('Keyword')) ||
    (isTyped && carriesGenericType(fallback, declaredNames, checkCollect))
  );
}

function componentGenerics(
  input: {
    fn: NodePath<IFunction>;
    program: NodePath<Program>;
    source?: ISfcSource;
  },
  isTyped: boolean,
  typeNames: Set<string>,
  refusedTypes?: ReadonlySet<string>,
) {
  const params = input.fn.node.typeParameters;
  const declared = t.isTSTypeParameterDeclaration(params) ? params.params : [];
  const declaredNames = new Set(declared.map(param => param.name));
  const pendingNames = new Set<string>();
  const checkCollect = typeCarrier(
    input.program,
    pendingNames,
    input.source?.siblings,
  );
  const printed =
    declared.length > 0 &&
    declared.every(param =>
      canKeepGeneric(param, isTyped, declaredNames, checkCollect),
    )
      ? declared.map(param => printCode(param))
      : [];
  const keepsGenerics =
    printed.length > 0 && printed.every(text => !text.includes('"'));
  const kept = keepsGenerics ? declared : [];
  if (keepsGenerics) {
    for (const name of pendingNames) typeNames.add(name);
  }
  const collect = typeCarrier(input.program, typeNames, input.source?.siblings);
  const localTypes = new Set(kept.map(param => param.name));
  // Omitted generic params cannot be named, but concrete body types remain valid
  const dropped = new Set(
    keepsGenerics ? [] : declared.map(param => param.name),
  );
  const carry = isTyped
    ? (names: string[]) =>
        !names.some(n => dropped.has(n) || refusedTypes?.has(n) === true) &&
        collect(names.filter(name => !localTypes.has(name)))
    : undefined;
  return {
    carry,
    generics: keepsGenerics ? printed.join(', ') : '',
  };
}

function preserveGenericFunction(
  source: Statement,
  output: Statement,
  carry: ITypeCarrier | undefined,
  context: { typeNames: Set<string>; program: NodePath<Program> },
): void {
  if (
    !carry ||
    !t.isFunctionDeclaration(source) ||
    !t.isFunctionDeclaration(output)
  )
    return;
  const params = t.isTSTypeParameterDeclaration(source.typeParameters)
    ? source.typeParameters.params
    : [];
  const localNames = new Set(params.map(param => param.name));
  const names: string[] = [];
  for (const part of [
    source.typeParameters,
    source.returnType,
    ...source.params,
  ]) {
    if (!part) continue;
    t.traverseFast(part, node => {
      if (!t.isTSTypeReference(node)) return;
      let root = node.typeName;
      while (t.isTSQualifiedName(root)) root = root.left;
      if (t.isIdentifier(root) && !localNames.has(root.name))
        names.push(root.name);
    });
  }
  const { body } = context.program.node;
  const hasForeign = body.some(
    statement =>
      t.isImportDeclaration(statement) &&
      statement.specifiers.some(specifier =>
        names.includes(specifier.local.name),
      ) &&
      !statement.source.value.startsWith('.'),
  );
  if (!params.length && !hasForeign) return;
  if (!carry(names)) {
    if (!hasForeign) return;
    for (const name of names) context.typeNames.add(name);
  }
  output.typeParameters = source.typeParameters;
  output.returnType = source.returnType;
  output.params = source.params;
}
// The script half: the props line and the body, both under the types the port can carry
export function printSfcSetup(
  input: {
    fn: NodePath<IFunction>;
    program: NodePath<Program>;
    source?: ISfcSource;
  },
  dialect: {
    isTyped: boolean;
    propsLine: (
      props: IProps,
      slotName: string | null,
      typing: IPropsTyping,
    ) => string;
  },
  body: NodePath<BlockStatement>,
  line: {
    props: IProps;
    slotName: string | null;
    requiredRestProps?: ReadonlySet<string>;
  },
) {
  const typeNames = new Set<string>();
  const { carry, generics } = componentGenerics(
    input,
    dialect.isTyped,
    typeNames,
    input.source?.refusedTypes,
  );
  const keptPropNames = new Set(
    line.props.kept.flatMap(each =>
      t.isObjectProperty(each) ? [boundName(each)] : [],
    ),
  );
  const statements = body.node.body.map(each => {
    markLocalTypeQueries(each, keptPropNames);
    const stripped = stripStatementTypes(each, carry);
    preserveGenericFunction(each, stripped, carry, {
      typeNames,
      program: input.program,
    });
    return printModule(stripped);
  });
  const typing = {
    declared: propsTypeOf(input.fn),
    carry,
    program: input.program,
    requiredRestProps: line.requiredRestProps,
    commonUnionProps: input.source?.commonUnionProps,
    indexedProps: input.source?.indexedProps,
    declaredProps: input.source?.declaredProps,
    isGeneric: generics !== '',
  };
  const declared = dialect.propsLine(line.props, line.slotName, typing);
  return {
    setup: `${declared}${statements.join('\n')}\n`,
    typeNames,
    generics,
  };
}
