// Kept apart so prop-names stays readable: one helper per type-level construct
import type {
  TSConditionalType,
  TSInterfaceDeclaration,
  TSMappedType,
  TSType,
  TSTypeAliasDeclaration,
  TSTypeReference,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';

export type IPropMember = { name: string; isRequired: boolean };

const KEYOF_OPERATOR = 'keyof';
const PROPS_WITH_CHILDREN = 'PropsWithChildren';

// TypeScript's wrappers that keep every member name, and what each does to a member
const MEMBER_WRAPPERS = new Map<string, (member: IPropMember) => IPropMember>([
  ['Readonly', member => member],
  ['Partial', member => ({ ...member, isRequired: false })],
  ['Required', member => ({ ...member, isRequired: true })],
]);

// `Omit` drops the members its keys name and `Pick` keeps only those
const KEY_FILTERS = new Map<string, (isNamed: boolean) => boolean>([
  ['Omit', isNamed => !isNamed],
  ['Pick', isNamed => isNamed],
]);

export function matchesTypeName(
  typeName: TSTypeReference['typeName'],
  ...names: string[]
): boolean {
  if (t.isIdentifier(typeName)) return names.includes(typeName.name);
  if (!t.isTSQualifiedName(typeName)) return false;
  return names.includes(typeName.right.name);
}

type IResolvedPropRef<TSource> =
  | { isNative: true }
  | {
      isNative: false;
      key: string;
      declaration: TSInterfaceDeclaration | TSTypeAliasDeclaration;
      source: TSource;
    };

export type IPropTypeOps<TSource> = {
  membersOf: (type: TSType, source: TSource) => IPropMember[];
  boundOf: (
    name: string,
    source: TSource,
  ) => { type: TSType; source: TSource } | undefined;
  isOpen: (name: string, source: TSource) => boolean;
  resolveType: (
    name: string,
    args: readonly TSType[],
    source: TSource,
  ) => IResolvedPropRef<TSource> | null;
  unlisted: (what: string) => never;
};

const isKeyof = (
  type: TSType | null | undefined,
): type is TSType & { typeAnnotation: TSType } =>
  Boolean(type && t.isTSTypeOperator(type) && type.operator === KEYOF_OPERATOR);

const DIRECT_OBJECT_TYPES: ReadonlySet<TSType['type']> = new Set([
  'TSTypeLiteral',
  'TSMappedType',
  'TSObjectKeyword',
  'TSFunctionType',
  'TSConstructorType',
  'TSTupleType',
  'TSArrayType',
]);

const isPrimitiveNonObject = (type: TSType): boolean =>
  t.isTSStringKeyword(type) ||
  t.isTSNumberKeyword(type) ||
  t.isTSBooleanKeyword(type) ||
  t.isTSBigIntKeyword(type) ||
  t.isTSSymbolKeyword(type) ||
  t.isTSNullKeyword(type) ||
  t.isTSUndefinedKeyword(type) ||
  t.isTSVoidKeyword(type) ||
  t.isTSNeverKeyword(type) ||
  t.isTSLiteralType(type);

type IRefStep<TSource> =
  | { done: false; type: TSType; source: TSource }
  | { done: true; resolved: IResolvedPropRef<TSource> | null };

function followTypeRef<TSource>(
  type: TSType,
  source: TSource,
  ops: IPropTypeOps<TSource>,
  allowOpen: boolean,
): IRefStep<TSource> {
  if (!t.isTSTypeReference(type) || !t.isIdentifier(type.typeName)) {
    return { done: true, resolved: null };
  }
  const { name } = type.typeName;
  const args = type.typeParameters?.params ?? [];
  if (args.length === 0) {
    const bound = ops.boundOf(name, source);
    if (bound) return { done: false, type: bound.type, source: bound.source };
    if (allowOpen && ops.isOpen(name, source)) {
      return { done: true, resolved: null };
    }
  }
  return { done: true, resolved: ops.resolveType(name, args, source) };
}

function refIsObjectType<TSource>(
  type: TSType,
  source: TSource,
  ops: IPropTypeOps<TSource>,
  seen: ReadonlySet<string>,
): boolean | null {
  const step = followTypeRef(type, source, ops, true);
  if (!step.done) return isObjectType(step.type, step.source, ops, seen);
  const { resolved } = step;
  if (resolved === null) return null;
  if (resolved.isNative) return true;
  if (seen.has(resolved.key)) return null;
  if (t.isTSInterfaceDeclaration(resolved.declaration)) return true;
  return isObjectType(
    resolved.declaration.typeAnnotation,
    resolved.source,
    ops,
    new Set(seen).add(resolved.key),
  );
}

function isObjectType<TSource>(
  type: TSType,
  source: TSource,
  ops: IPropTypeOps<TSource>,
  seen: ReadonlySet<string> = new Set(),
): boolean | null {
  if (t.isTSParenthesizedType(type)) {
    return isObjectType(type.typeAnnotation, source, ops, seen);
  }
  if (DIRECT_OBJECT_TYPES.has(type.type)) return true;
  if (isPrimitiveNonObject(type)) return false;
  if (t.isTSIntersectionType(type)) {
    const results = type.types.map(each =>
      isObjectType(each, source, ops, seen),
    );
    return results.includes(null) ? null : results.every(Boolean);
  }
  if (t.isTSUnionType(type)) {
    const results = type.types.map(each =>
      isObjectType(each, source, ops, seen),
    );
    if (results.includes(null)) return null;
    if (results.every(Boolean)) return true;
    return results.every(each => each === false) ? false : null;
  }
  return refIsObjectType(type, source, ops, seen);
}

function extendsLiteralMembers<TSource>(
  type: TSConditionalType,
  source: TSource,
  ops: IPropTypeOps<TSource>,
): IPropMember[] | null {
  if (!t.isTSTypeLiteral(type.extendsType)) return null;
  const requiredKeys: string[] = [];
  for (const member of type.extendsType.members) {
    if (!t.isTSPropertySignature(member)) return null;
    if (member.optional) continue;
    if (t.isIdentifier(member.key)) requiredKeys.push(member.key.name);
    else if (t.isStringLiteral(member.key)) requiredKeys.push(member.key.value);
    else return null;
  }
  const checkMembers = ops.membersOf(type.checkType, source);
  const byName = new Map(checkMembers.map(member => [member.name, member]));
  const hasAllKeys = requiredKeys.every(key => byName.has(key));
  const target = hasAllKeys ? type.trueType : type.falseType;
  return ops.membersOf(target, source);
}

export function conditionalMembers<TSource>(
  type: TSConditionalType,
  source: TSource,
  ops: IPropTypeOps<TSource>,
): IPropMember[] {
  const fromLiteral = extendsLiteralMembers(type, source, ops);
  if (fromLiteral !== null) return fromLiteral;
  if (!t.isTSObjectKeyword(type.extendsType)) {
    return ops.unlisted(`props type ${printCode(type)}`);
  }
  const isObj = isObjectType(type.checkType, source, ops);
  if (isObj === null) return ops.unlisted(`props type ${printCode(type)}`);
  return ops.membersOf(isObj ? type.trueType : type.falseType, source);
}

export function mappedMembers<TSource>(
  type: TSMappedType,
  source: TSource,
  ops: IPropTypeOps<TSource>,
): IPropMember[] {
  if (type.nameType != null) {
    return ops.unlisted(`props type ${printCode(type)}`);
  }
  const { constraint } = type.typeParameter;
  if (!isKeyof(constraint)) {
    return ops.unlisted(`props type ${printCode(type)}`);
  }
  const members = ops.membersOf(constraint.typeAnnotation, source);
  if (type.optional === true || type.optional === '+') {
    return members.map(member => ({ ...member, isRequired: false }));
  }
  if (type.optional === '-') {
    return members.map(member => ({ ...member, isRequired: true }));
  }
  return members;
}

function refKeyNames<TSource>(
  type: TSType,
  source: TSource,
  ops: IPropTypeOps<TSource>,
  seen: ReadonlySet<string>,
): string[] | null {
  const step = followTypeRef(type, source, ops, false);
  if (!step.done) return keyNames(step.type, step.source, ops, seen);
  const { resolved } = step;
  if (resolved === null || resolved.isNative) return null;
  if (!t.isTSTypeAliasDeclaration(resolved.declaration)) return null;
  if (seen.has(resolved.key)) return null;
  return keyNames(
    resolved.declaration.typeAnnotation,
    resolved.source,
    ops,
    new Set(seen).add(resolved.key),
  );
}

function unionKeyNames<TSource>(
  types: readonly TSType[],
  source: TSource,
  ops: IPropTypeOps<TSource>,
  seen: ReadonlySet<string>,
): string[] | null {
  const names: string[] = [];
  for (const each of types) {
    const inner = keyNames(each, source, ops, seen);
    if (inner === null) return null;
    names.push(...inner);
  }
  return names;
}

// The names a key type stands for: literals, unions of them, and the keys of an object type
function keyNames<TSource>(
  type: TSType,
  source: TSource,
  ops: IPropTypeOps<TSource>,
  seen: ReadonlySet<string> = new Set(),
): string[] | null {
  if (t.isTSLiteralType(type)) {
    return t.isStringLiteral(type.literal) ? [type.literal.value] : null;
  }
  if (isKeyof(type)) {
    return ops.membersOf(type.typeAnnotation, source).map(m => m.name);
  }
  if (t.isTSTypeReference(type)) return refKeyNames(type, source, ops, seen);
  if (t.isTSUnionType(type))
    return unionKeyNames(type.types, source, ops, seen);
  return null;
}

function propsWithChildrenMembers<TSource>(
  type: TSTypeReference,
  source: TSource,
  ops: IPropTypeOps<TSource>,
): IPropMember[] {
  const [wrapped] = type.typeParameters?.params ?? [];
  if (
    wrapped === undefined ||
    t.isTSUnknownKeyword(wrapped) ||
    t.isTSUndefinedKeyword(wrapped)
  ) {
    return [];
  }
  return ops.membersOf(wrapped, source);
}

// The members of `Readonly<X>`, `PropsWithChildren<X>`, `Omit<X, K>`, or null
export function wrappedMembers<TSource>(
  type: TSType,
  source: TSource,
  ops: IPropTypeOps<TSource>,
): IPropMember[] | null {
  if (!t.isTSTypeReference(type)) return null;
  if (matchesTypeName(type.typeName, PROPS_WITH_CHILDREN)) {
    return propsWithChildrenMembers(type, source, ops);
  }
  if (!t.isIdentifier(type.typeName)) return null;
  const { name } = type.typeName;
  const [wrapped, keys] = type.typeParameters?.params ?? [];
  if (wrapped === undefined) return null;
  const wrapper = MEMBER_WRAPPERS.get(name);
  if (wrapper) return ops.membersOf(wrapped, source).map(wrapper);
  const keep = KEY_FILTERS.get(name);
  if (keep === undefined) return null;
  const names = keys === undefined ? null : keyNames(keys, source, ops);
  if (names === null) return ops.unlisted(`props type ${printCode(type)}`);
  return ops
    .membersOf(wrapped, source)
    .filter(member => keep(names.includes(member.name)));
}
