// The destructured props of a component as signals of `setup`, and the reads of them in its body
import type { NodePath } from '@babel/traverse';
import type {
  Expression,
  Function as IFunction,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { shorthandProperty } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import { boundName, propKey } from '../vue-sfc/component.ts';
import type { IProps } from '../vue-sfc/component.ts';
import { isHookName } from '../react-shapes.ts';
import { PORT_RUNTIME, replaceReads } from '../vue-sfc/hooks.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import type { IPropMember } from './prop-names.ts';

// The static of the copied base that fails a read of a required input nobody set
const REQUIRED_GUARD = 'required';

const call = (name: string): Expression =>
  t.callExpression(t.identifier(name), []);
const constant = (name: string, init: Expression): Statement =>
  t.variableDeclaration('const', [
    t.variableDeclarator(t.identifier(name), init),
  ]);

type IPropSource = {
  fn: NodePath<IFunction>;
  props: IProps;
  // The name of the signal `setup` takes
  source: string;
  rules: IHookRules;
  inputs: IPropMember[];
  // The class the component extends, which holds the guard of a required input
  base: string;
};

// A destructured prop is a computed of its own, so what reads it reruns only when it changes
export function propSignals({
  fn,
  props,
  source,
  rules,
  inputs,
  base,
}: IPropSource) {
  const kept = props.kept.flatMap(each =>
    t.isObjectProperty(each) ? [boundName(each)] : [],
  );
  const keyOf = new Map(
    props.kept.flatMap(each =>
      t.isObjectProperty(each)
        ? [[boundName(each), propKey(each)] as const]
        : [],
    ),
  );
  const names = props.restName === null ? kept : [...kept, props.restName];
  if (names.length === 0) return { names, statements: [] };
  for (const name of names) replaceReads(fn.scope, name, () => call(name));
  const rest =
    props.restName === null
      ? []
      : [t.restElement(t.identifier(props.restName))];
  const pattern = t.objectPattern([...props.kept, ...rest]);
  const split = t.blockStatement([
    t.variableDeclaration('const', [
      t.variableDeclarator(pattern, call(source)),
    ]),
    t.returnStatement(
      t.objectExpression(names.map(name => shorthandProperty(name))),
    ),
  ]);
  const derived = (
    body: Parameters<typeof t.arrowFunctionExpression>[1],
  ): Expression => rules.reactivity.derive(t.arrowFunctionExpression([], body));
  const bound = fn.scope.generateUid('bound');
  const required = new Set(
    inputs.filter(each => each.isRequired).map(each => each.name),
  );
  const guard = t.memberExpression(
    t.identifier(base),
    t.identifier(REQUIRED_GUARD),
  );
  const each = names.map(name => {
    const read = t.memberExpression(call(bound), t.identifier(name));
    const key = keyOf.get(name);
    if (
      key === undefined ||
      !required.has(key) ||
      name === fn.node.extra?.nullGuardedInput
    )
      return constant(name, derived(read));
    return constant(
      name,
      derived(
        t.callExpression(t.cloneNode(guard), [read, t.stringLiteral(key)]),
      ),
    );
  });
  return { names, statements: [constant(bound, derived(split)), ...each] };
}

const isStateStart = (path: NodePath): boolean =>
  path.isCallExpression() &&
  t.isIdentifier(path.node.callee, { name: PORT_RUNTIME.createState });

const isHookCall = (path: NodePath): boolean =>
  path.isCallExpression() &&
  t.isIdentifier(path.node.callee) &&
  isHookName(path.node.callee.name);

const isHookArgument = (path: NodePath): boolean =>
  path.findParent(isHookCall) !== null;

// `setup` runs once, so outside a callback only what starts a state may be read
function startReads(
  fn: NodePath<IFunction>,
  name: string,
): Map<NodePath, NodePath[]> {
  const byStart = new Map<NodePath, NodePath[]>();
  for (const reference of fn.scope.getBinding(name)?.referencePaths ?? []) {
    if (reference.getFunctionParent() !== fn) continue;
    const start = reference.findParent(isStateStart);
    // Every read is `name()` by now, so a name that is not the callee is no read to replace
    const read = reference.key === 'callee' ? reference.parentPath : null;
    // A hook takes the value the prop held as `setup` ran, as React's first render did
    if (!start && isHookArgument(reference)) continue;
    if (!start || !read)
      return refuse(
        `${name} is read once in the body: no rule for a value derived there`,
      );
    byStart.set(start, [...(byStart.get(start) ?? []), read]);
  }
  return byStart;
}

// A start that reads a signal twice takes it into a local, which TypeScript can narrow
export function settleBodyReads(
  fn: NodePath<IFunction>,
  names: readonly string[],
): void {
  fn.scope.crawl();
  for (const name of names) {
    for (const [start, reads] of startReads(fn, name)) {
      if (reads.length < 2) continue;
      const local = fn.scope.generateUid(name);
      for (const read of reads) read.replaceWith(t.identifier(local));
      const statement =
        start.getStatementParent() ??
        refuse('a state started outside a statement');
      statement.insertBefore(constant(local, call(name)));
    }
  }
}
