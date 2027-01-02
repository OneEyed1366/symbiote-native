// `const { a, ...rest } = this.props` as reads of `this.props`, which the class rules name
import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  Expression,
  Node,
  ObjectPattern,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { PROPS } from './react-shapes.ts';
import { replaceReads } from './vue-sfc/hooks.ts';

const thisProps = () =>
  t.memberExpression(t.thisExpression(), t.identifier(PROPS));
const thisPropMember = (prop: string) =>
  t.memberExpression(thisProps(), t.identifier(prop));

function propExpr(prop: string, fallback: Expression | null): Expression {
  if (fallback === null) return thisPropMember(prop);
  return t.conditionalExpression(
    t.binaryExpression('===', thisPropMember(prop), t.identifier('undefined')),
    t.cloneNode(fallback, true),
    thisPropMember(prop),
  );
}

function namedPairOf(
  entry: ObjectPattern['properties'][number],
): [string, string, Expression | null] | null {
  if (!t.isObjectProperty(entry) || !t.isIdentifier(entry.key)) return null;
  if (t.isIdentifier(entry.value))
    return [entry.key.name, entry.value.name, null];
  if (!t.isAssignmentPattern(entry.value)) return null;
  const { left, right } = entry.value;
  if (!t.isIdentifier(left) || !t.isExpression(right)) return null;
  return [entry.key.name, left.name, right];
}

// `[prop, local, default]` triples and a rest name. Null where a name is written again or the
// rest is used other than in a JSX spread, as no read of `this.props` says that
function readUnpacking({ node, scope }: NodePath<VariableDeclarator>) {
  const { id, init } = node;
  if (!t.matchesPattern(init, `this.${PROPS}`) || !t.isObjectPattern(id))
    return null;
  const named: [string, string, Expression | null][] = [];
  let rest: string | null = null;
  for (const entry of id.properties) {
    if (t.isRestElement(entry) && t.isIdentifier(entry.argument)) {
      rest = entry.argument.name;
      continue;
    }
    const pair = namedPairOf(entry);
    if (pair === null) return null;
    named.push(pair);
  }
  const isWritten = named.some(
    ([, local]) => scope.getBinding(local)?.constantViolations.length,
  );
  if (isWritten) return null;
  const spreads =
    rest === null ? [] : (scope.getBinding(rest)?.referencePaths ?? []);
  const isSpreadOnly = spreads.every(each =>
    each.parentPath?.isJSXSpreadAttribute(),
  );
  return isSpreadOnly ? { named, rest } : null;
}

// What a `...rest` leaves out, and which reads of `this.props` stand for it and not for all
export type IUnpacked = { leftOut: string[]; restReads: ReadonlySet<Node> };

export function unpackThisProps(
  declaration: NodePath<ClassDeclaration>,
): IUnpacked {
  let leftOut: string[] | null = null;
  const restReads = new Set<Node>();
  declaration.traverse({
    VariableDeclarator(path) {
      const unpacking = readUnpacking(path);
      if (unpacking === null) return;
      const { named, rest } = unpacking;
      if (rest !== null && leftOut !== null) return;
      for (const [prop, local, fallback] of named) {
        replaceReads(path.scope, local, () => propExpr(prop, fallback));
      }
      if (rest !== null) {
        replaceReads(path.scope, rest, () => {
          const read = thisProps();
          restReads.add(read);
          return read;
        });
        leftOut = named.map(([prop]) => prop);
      }
      path.remove();
    },
  });
  return { leftOut: leftOut ?? [], restReads };
}
