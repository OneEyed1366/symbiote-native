import type { NodePath } from '@babel/traverse';
import type {
  Program,
  TSType,
  TSTypeAnnotation,
  TSTypeElement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import type { ITypeCarrier } from '../codegen.ts';
import type { ObjectPattern } from '@babel/types';

export type IProps = {
  kept: ObjectPattern['properties'];
  names: string[];
  childrenName: string | null;
  restName: string | null;
  refName: string | null;
};

export type IPropsTyping = {
  declared: TSTypeAnnotation | null;
  carry: ITypeCarrier | undefined;
  program: NodePath<Program>;
  requiredRestProps?: ReadonlySet<string>;
  commonUnionProps?: ReadonlyMap<string, boolean>;
  indexedProps?: ReadonlyMap<string, boolean>;
  declaredProps?: ReadonlyMap<string, boolean>;
  isGeneric?: boolean;
};

const REF_PROP_NAME = 'ref';

// Vue's `ref` is not an attr; without it `React.Ref` cannot make the props type foreign to SFC
export function withoutRefType(type: TSType): TSType {
  if (t.isTSParenthesizedType(type)) return withoutRefType(type.typeAnnotation);
  if (t.isTSTypeLiteral(type)) {
    return t.tsTypeLiteral(
      type.members.filter(member => {
        if (!t.isTSPropertySignature(member)) return true;
        if (t.isIdentifier(member.key))
          return member.key.name !== REF_PROP_NAME;
        return !(
          t.isStringLiteral(member.key) && member.key.value === REF_PROP_NAME
        );
      }),
    );
  }
  if (!t.isTSIntersectionType(type)) return type;
  const parts = type.types
    .map(withoutRefType)
    .filter(part => !(t.isTSTypeLiteral(part) && part.members.length === 0));
  return parts.length === 1 ? parts[0] : t.tsIntersectionType(parts);
}

export function restPropMembers(
  props: IProps,
  {
    declared,
    requiredRestProps,
    commonUnionProps,
    indexedProps,
    declaredProps,
  }: IPropsTyping,
): TSTypeElement[] | null {
  if (declared === null) return null;
  const isCommonUnion =
    t.isTSUnionType(declared.typeAnnotation) &&
    commonUnionProps !== undefined &&
    props.names.every(name => commonUnionProps.has(name));
  const allProps = props.restName === null ? indexedProps : undefined;
  let flagMap: ReadonlyMap<string, boolean> | undefined;
  if (allProps) flagMap = allProps;
  else if (isCommonUnion) flagMap = commonUnionProps;
  else if (requiredRestProps === undefined && props.restName !== null)
    flagMap = declaredProps;
  if (!flagMap && requiredRestProps === undefined) return null;
  if (flagMap && !props.names.every(name => flagMap.has(name))) return null;
  const required = flagMap
    ? new Set(
        [...flagMap]
          .filter(([, isRequired]) => isRequired)
          .map(([name]) => name),
      )
    : requiredRestProps;
  const names = allProps ? [...allProps.keys()] : props.names;
  return names.map(name => {
    const key = t.tsLiteralType(t.stringLiteral(name));
    const index = allProps
      ? t.tsTypeReference(
          t.identifier('Extract'),
          t.tsTypeParameterInstantiation([
            key,
            t.tsTypeOperator(t.cloneNode(declared.typeAnnotation)),
          ]),
        )
      : key;
    const member = t.tsPropertySignature(
      t.isValidIdentifier(name) ? t.identifier(name) : t.stringLiteral(name),
      t.tsTypeAnnotation(
        t.tsIndexedAccessType(
          withoutRefType(t.cloneNode(declared.typeAnnotation, true)),
          index,
        ),
      ),
    );
    member.optional = !required?.has(name);
    return member;
  });
}
