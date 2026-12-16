// `const { a, ...rest } = this.props` as reads of `this.props`, which the class rules name
import type { NodePath } from '@babel/traverse';
import type { ClassDeclaration, Node, VariableDeclarator } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { PROPS } from './react-shapes.ts';
import { replaceReads } from './vue-sfc/hooks.ts';

const thisProps = () =>
  t.memberExpression(t.thisExpression(), t.identifier(PROPS));

// `const {...} = this.props` as `[prop, local]` pairs and a rest name. Null where a name is written
// again or the rest is used other than in a JSX spread, as no read of `this.props` says that
function readUnpacking({ node, scope }: NodePath<VariableDeclarator>) {
  const { id, init } = node;
  if (!t.matchesPattern(init, `this.${PROPS}`) || !t.isObjectPattern(id))
    return null;
  const named: [string, string][] = [];
  let rest: string | null = null;
  for (const entry of id.properties) {
    if (t.isRestElement(entry) && t.isIdentifier(entry.argument))
      rest = entry.argument.name;
    else if (
      t.isObjectProperty(entry) &&
      t.isIdentifier(entry.key) &&
      t.isIdentifier(entry.value)
    ) {
      named.push([entry.key.name, entry.value.name]);
    } else return null;
  }
  const isWritten = named.some(
    ([, local]) => scope.getBinding(local)?.constantViolations.length,
  );
  const spreads =
    rest === null ? [] : (scope.getBinding(rest)?.referencePaths ?? []);
  const isSpreadOnly = spreads.every(each =>
    each.parentPath?.isJSXSpreadAttribute(),
  );
  return !isWritten && isSpreadOnly ? { named, rest } : null;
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
      for (const [prop, local] of named) {
        const read = () => t.memberExpression(thisProps(), t.identifier(prop));
        replaceReads(path.scope, local, read);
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
