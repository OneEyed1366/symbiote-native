// Lowers a memoized local+forwarded ref callback with optional literal markers for Vue
import type { Binding, NodePath } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  Function as IFunction,
  Node,
  VariableDeclarator,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { REACT_API, isFunctionValue, unwrapCasts } from '../react-shapes.ts';
import { hookNameOf } from './hooks.ts';
import type { IHookRules } from './hook-rules.ts';
import {
  CURRENT_PROP,
  isIdentifierNamed,
  isNullGuardDispatch,
  memberAssignmentOf,
} from './ref-ast.ts';
import { isRefAttribute } from './template.ts';

type IMemoSite = {
  body: NodePath<BlockStatement>;
  props: { refName: string | null };
};

const isLiteralMarkerValue = (node: Expression): boolean =>
  t.isBooleanLiteral(node) ||
  t.isStringLiteral(node) ||
  t.isNumericLiteral(node) ||
  t.isNullLiteral(node);

function localRefWrittenBy(
  handler: IFunction,
  site: IMemoSite,
  refName: string,
  localRefs: ReadonlySet<string>,
): string | null {
  const [nodeParam] = handler.params;
  if (handler.params.length !== 1 || !t.isIdentifier(nodeParam)) return null;
  if (!t.isBlockStatement(handler.body) || handler.body.body.length !== 3) {
    return null;
  }
  const [assign, guard, dispatch] = handler.body.body;
  if (!t.isExpressionStatement(assign)) return null;
  const localAssign = memberAssignmentOf(assign);
  if (!localAssign || localAssign.property !== CURRENT_PROP) return null;
  const localRef = localAssign.object;
  if (localRef === refName || !localRefs.has(localRef)) return null;
  if (site.body.scope.getBinding(localRef)?.constant !== true) return null;
  if (!isIdentifierNamed(localAssign.right, nodeParam.name)) return null;
  return isNullGuardDispatch({
    guard,
    dispatch,
    refName,
    valueName: nodeParam.name,
    exit: 'return',
  })
    ? localRef
    : null;
}

function localRefFromMemoFactory(
  factory: Node,
  site: IMemoSite,
  refName: string,
  localRefs: ReadonlySet<string>,
): string | null {
  if (!isFunctionValue(factory) || factory.params.length !== 0) return null;
  if (!t.isBlockStatement(factory.body)) return null;
  const statements = factory.body.body;
  if (statements.length < 2) return null;
  const [decl, ...rest] = statements;
  const last = rest.pop();
  if (!t.isVariableDeclaration(decl, { kind: 'const' })) return null;
  if (decl.declarations.length !== 1) return null;
  const [handlerDecl] = decl.declarations;
  if (!t.isIdentifier(handlerDecl.id) || !handlerDecl.init) return null;
  const handlerName = handlerDecl.id.name;
  if (
    !t.isReturnStatement(last) ||
    !isIdentifierNamed(last.argument ?? undefined, handlerName)
  ) {
    return null;
  }
  const hasOnlyLiteralMarkers = rest.every(stmt => {
    if (!t.isExpressionStatement(stmt)) return false;
    const marker = memberAssignmentOf(stmt);
    return (
      marker !== null &&
      marker.object === handlerName &&
      marker.property !== CURRENT_PROP &&
      marker.property !== '__proto__' &&
      isLiteralMarkerValue(marker.right)
    );
  });
  if (!hasOnlyLiteralMarkers) return null;
  const handler = unwrapCasts(handlerDecl.init);
  if (!isFunctionValue(handler)) return null;
  return localRefWrittenBy(handler, site, refName, localRefs);
}

export function hasOnlyRefAttributeUses(binding: Binding): boolean {
  return (
    binding.constant &&
    binding.referencePaths.length > 0 &&
    binding.referencePaths.every(refPath => {
      const container = refPath.parentPath;
      const attr = container?.parentPath?.node;
      return (
        container?.isJSXExpressionContainer() === true &&
        t.isJSXAttribute(attr) &&
        isRefAttribute(attr)
      );
    })
  );
}

function localRefFromMemoDeclarator(
  declarator: VariableDeclarator,
  context: {
    site: IMemoSite;
    refName: string;
    rules: IHookRules;
    localRefs: ReadonlySet<string>;
  },
): string | null {
  const { site, refName, rules, localRefs } = context;
  const { id, init } = declarator;
  if (!t.isIdentifier(id) || !init) return null;
  const call = unwrapCasts(init);
  if (
    !t.isCallExpression(call) ||
    hookNameOf(call, rules) !== REACT_API.useMemo
  ) {
    return null;
  }
  if (call.arguments.length !== 2) return null;
  const [factory, deps] = call.arguments;
  if (!t.isArrayExpression(deps) || deps.elements.length !== 1) return null;
  const [dep] = deps.elements;
  if (!dep || !isIdentifierNamed(dep, refName)) return null;
  const binding = site.body.scope.getBinding(id.name);
  if (!binding || !hasOnlyRefAttributeUses(binding)) return null;
  return localRefFromMemoFactory(factory, site, refName, localRefs);
}

export function unmergeMemoizedRef(
  site: IMemoSite,
  rules: IHookRules,
  localRefs: ReadonlySet<string>,
): string | null {
  const { refName } = site.props;
  if (refName === null) return null;
  site.body.scope.crawl();
  for (const statement of site.body.get('body')) {
    if (!statement.isVariableDeclaration()) continue;
    const { declarations } = statement.node;
    if (declarations.length !== 1) continue;
    const [declarator] = declarations;
    const localRef = localRefFromMemoDeclarator(declarator, {
      site,
      refName,
      rules,
      localRefs,
    });
    if (localRef === null || !t.isIdentifier(declarator.id)) continue;
    const binding = site.body.scope.getBinding(declarator.id.name);
    for (const refPath of binding?.referencePaths ?? []) {
      refPath.replaceWith(t.identifier(localRef));
    }
    statement.remove();
    return localRef;
  }
  return null;
}
