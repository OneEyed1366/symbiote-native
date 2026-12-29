import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  Function as IFunction,
  Program,
  TSPropertySignature,
  TSType,
  TSTypeElement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { findTypeDeclaration } from '../flow-native-options.ts';

const droppedRefs = new WeakMap<Program, Map<string, TSType>>();

export function rememberDroppedRef(
  program: Program,
  typeName: string,
  member: TSPropertySignature,
): void {
  const ann = member.typeAnnotation?.typeAnnotation;
  if (!t.isTSTypeReference(ann)) return;
  const [inner] = ann.typeParameters?.params ?? [];
  if (!inner) return;
  let table = droppedRefs.get(program);
  if (!table) {
    table = new Map();
    droppedRefs.set(program, table);
  }
  table.set(typeName, t.cloneNode(inner, true));
}

function memberNamed(members: TSTypeElement[], refName: string): TSType | null {
  for (const member of members) {
    if (
      t.isTSPropertySignature(member) &&
      t.isIdentifier(member.key, { name: refName }) &&
      member.typeAnnotation
    ) {
      return member.typeAnnotation.typeAnnotation;
    }
  }
  return null;
}

function refMemberType(
  program: Program,
  propsType: TSType,
  refName: string,
): TSType | null {
  if (t.isTSIntersectionType(propsType)) {
    for (const part of propsType.types) {
      const found = refMemberType(program, part, refName);
      if (found) return found;
    }
    return null;
  }
  if (t.isTSTypeLiteral(propsType)) {
    return memberNamed(propsType.members, refName);
  }
  if (!t.isTSTypeReference(propsType) || !t.isIdentifier(propsType.typeName)) {
    return null;
  }
  const decl = findTypeDeclaration(program, propsType.typeName.name);
  if (t.isTSInterfaceDeclaration(decl)) {
    return memberNamed(decl.body.body, refName);
  }
  if (t.isTSTypeAliasDeclaration(decl)) {
    return refMemberType(program, decl.typeAnnotation, refName);
  }
  return null;
}

function unwrapRefInner(raw: TSType | null): TSType | null {
  if (!raw || !t.isTSTypeReference(raw)) return null;
  const [inner] = raw.typeParameters?.params ?? [];
  return inner ? t.cloneNode(inner, true) : null;
}

function refPropHandleType(
  fn: NodePath<IFunction>,
  refName: string | null,
): TSType | null {
  if (refName === null) return null;
  const [firstParam] = fn.node.params;
  if (!t.isObjectPattern(firstParam) && !t.isIdentifier(firstParam))
    return null;
  const annotation = firstParam.typeAnnotation;
  if (!t.isTSTypeAnnotation(annotation)) return null;
  const program = fn.findParent(path => path.isProgram());
  if (!program?.isProgram()) return null;
  const propsType = annotation.typeAnnotation;
  const fromAst = unwrapRefInner(
    refMemberType(program.node, propsType, refName),
  );
  if (fromAst) return fromAst;
  if (t.isTSTypeReference(propsType) && t.isIdentifier(propsType.typeName)) {
    const saved = droppedRefs.get(program.node)?.get(propsType.typeName.name);
    if (saved) return t.cloneNode(saved, true);
  }
  return null;
}

// The type a caller holds: `useImperativeHandle<T>`, else the one `forwardRef<T>` declared,
// else the React 19 `ref` prop's target type. `unknown` names nothing, so methods type themselves
export function handleType(
  fn: NodePath<IFunction>,
  call: CallExpression,
  refName: string | null,
): TSType | null {
  const wrapper = fn.parentPath.node;
  const forwarded = t.isCallExpression(wrapper)
    ? wrapper.typeParameters?.params[0]
    : undefined;
  const declared =
    call.typeParameters?.params[0] ??
    forwarded ??
    refPropHandleType(fn, refName);
  return t.isTSUnknownKeyword(declared) ? null : declared;
}
