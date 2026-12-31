// Resolves `T extends HostComponent<infer P> ? P : never` over `typeof NativeView` to spec props
import type { TSConditionalType, TSType } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { nativeSpecOf } from '../native-views.ts';
import { matchesTypeName, type IPropMember } from './prop-names-mapped.ts';
import type { ITypeSourceBase } from './prop-names-typeof.ts';

function isMatchingHostInfer(type: TSConditionalType): boolean {
  const { extendsType, trueType } = type;
  if (
    !t.isTSTypeReference(extendsType) ||
    !matchesTypeName(extendsType.typeName, 'HostComponent')
  ) {
    return false;
  }
  const [inferred] = extendsType.typeParameters?.params ?? [];
  return (
    t.isTSInferType(inferred) &&
    t.isTSTypeReference(trueType) &&
    t.isIdentifier(trueType.typeName, { name: inferred.typeParameter.name })
  );
}

export function hostComponentInferMembers<TSource extends ITypeSourceBase>(
  type: TSConditionalType,
  source: TSource,
  membersOf: (inner: TSType, innerSource: TSource) => IPropMember[],
): IPropMember[] | null {
  if (!isMatchingHostInfer(type)) return null;
  const { checkType } = type;
  const bound =
    t.isTSTypeReference(checkType) && t.isIdentifier(checkType.typeName)
      ? source.typeArgs?.get(checkType.typeName.name)
      : { type: checkType, source };
  if (
    !bound ||
    !t.isTSTypeQuery(bound.type) ||
    !t.isIdentifier(bound.type.exprName)
  ) {
    return null;
  }
  const spec = nativeSpecOf(
    bound.source.file,
    bound.type.exprName.name,
    bound.source.readFile,
  );
  if (spec?.propsType == null) return null;
  return membersOf(t.tsTypeReference(t.identifier(spec.propsType)), {
    ...source,
    file: spec.specFile,
    typeArgs: undefined,
  });
}
