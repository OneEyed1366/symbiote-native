import type { TSType } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { attrsType } from '../codegen.ts';

export function untypedPropsType(
  pattern: ReturnType<typeof t.objectPattern>,
): TSType | null {
  const members: ReturnType<typeof t.tsPropertySignature>[] = [];
  let hasRest = false;
  for (const property of pattern.properties) {
    if (t.isRestElement(property)) {
      hasRest = true;
      continue;
    }
    if (
      !t.isObjectProperty(property) ||
      (!t.isIdentifier(property.key) && !t.isStringLiteral(property.key))
    ) {
      return null;
    }
    const member = t.tsPropertySignature(
      t.cloneNode(property.key),
      t.tsTypeAnnotation(t.tsAnyKeyword()),
    );
    member.optional = true;
    members.push(member);
  }
  if (members.length === 0) return null;
  const own = t.tsTypeLiteral(members);
  if (!hasRest) return own;
  return t.tsIntersectionType([own, attrsType(t.tsAnyKeyword())]);
}
