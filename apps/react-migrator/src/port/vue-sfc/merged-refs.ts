// `const both = merge(own, forwarded)` handed to an element: one node for the box and the caller
import type { Binding, NodePath } from '@babel/traverse';
import type { BlockStatement, VariableDeclarator } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { REACT_API } from '../react-shapes.ts';
import { hookNameOf } from './hooks.ts';
import type { IHookRules } from './hooks.ts';

type IMergeSite = {
  body: NodePath<BlockStatement>;
  props: { refName: string | null };
};

const isOnlyARef = ({ referencePaths }: Binding): boolean =>
  referencePaths.every(path => {
    const attribute = path.parentPath?.parentPath?.node;
    return (
      t.isJSXAttribute(attribute) &&
      t.isJSXIdentifier(attribute.name, { name: 'ref' })
    );
  });

// The `useRef` box the call joins with the forwarded ref, null where it joins anything else
function boxMergedBy(
  { id, init }: VariableDeclarator,
  site: IMergeSite,
  rules: IHookRules,
): string | null {
  if (
    !t.isIdentifier(id) ||
    !t.isCallExpression(init) ||
    init.arguments.length !== 2
  )
    return null;
  const names = init.arguments.flatMap(each =>
    t.isIdentifier(each) ? [each.name] : [],
  );
  const own = names.find(name => name !== site.props.refName);
  if (own === undefined || !names.includes(site.props.refName ?? ''))
    return null;
  const declared = site.body.scope.getBinding(own)?.path.node;
  const call = t.isVariableDeclarator(declared) ? declared.init : null;
  const isBox =
    t.isCallExpression(call) && hookNameOf(call, rules) === REACT_API.useRef;
  const binding = site.body.scope.getBinding(id.name);
  return isBox && binding !== undefined && isOnlyARef(binding) ? own : null;
}

// A merging helper of this file that nothing calls any more, which tsc would refuse
function dropOrphan(site: IMergeSite, name: string): void {
  const program = site.body.scope.getProgramParent();
  program.crawl();
  const binding = program.getOwnBinding(name);
  if (binding === undefined || binding.referenced) return;
  const { path } = binding;
  if (path.isFunctionDeclaration() && path.parentPath.isProgram())
    path.remove();
}

// Points the elements at the component's own box, whose name is returned, and drops the merge
export function unmergeRefs(
  site: IMergeSite,
  rules: IHookRules,
): string | null {
  if (site.props.refName === null) return null;
  site.body.scope.crawl();
  for (const statement of site.body.get('body')) {
    if (
      !statement.isVariableDeclaration() ||
      statement.node.declarations.length !== 1
    )
      continue;
    const [declarator] = statement.node.declarations;
    const own = boxMergedBy(declarator, site, rules);
    const { id, init } = declarator;
    if (own === null || !t.isIdentifier(id) || !t.isCallExpression(init))
      continue;
    const merged = site.body.scope.getBinding(id.name);
    for (const path of merged?.referencePaths ?? [])
      path.replaceWith(t.identifier(own));
    statement.remove();
    if (t.isIdentifier(init.callee)) dropOrphan(site, init.callee.name);
    return own;
  }
  return null;
}
