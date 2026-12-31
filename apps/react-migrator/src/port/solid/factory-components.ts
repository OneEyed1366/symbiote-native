import type { NodePath } from '@babel/traverse';
import type { FunctionDeclaration } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import type { IFactoryPrinter } from '../api-run.ts';
import { refuse } from '../ledger.ts';
import { containsJsx, unwrapComponent } from '../react-shapes.ts';
import { memoDerivedLocals } from '../vue-sfc/body-derived.ts';
import type { factoryComponent } from '../vue-sfc/factory.ts';
import type { IHookRules } from '../vue-sfc/hooks.ts';
import { TAG_KIND, isRefAttribute } from '../vue-sfc/template.ts';
import type { ITsxComponentInput } from '../vue-tsx/component.ts';

type IWrapper = Pick<
  ReturnType<typeof factoryComponent>,
  'returned' | 'inner' | 'refName'
>;

function forwardsNamedRef({ inner, refName }: IWrapper): boolean {
  if (refName === null) return false;
  const references = inner.scope.getBinding(refName)?.referencePaths ?? [];
  return references.some(path => {
    const container = path.parentPath;
    if (!container?.isJSXExpressionContainer()) return false;
    const attribute = container.parentPath;
    return attribute.isJSXAttribute() && !isRefAttribute(attribute.node);
  });
}

// Local bindings resolve as components before source tags; kept apart from `portFactoryComponents`
function factoryTagOf(
  owner: NodePath<FunctionDeclaration>,
  source: IFactoryPrinter,
): ITsxComponentInput['tagOf'] {
  return name => {
    if (t.isJSXIdentifier(name) && owner.scope.hasOwnBinding(name.name)) {
      return { kind: TAG_KIND.component, name: name.name };
    }
    const tag = source.tagOf(name);
    if (tag.kind === TAG_KIND.native)
      return refuse(
        'a native spec inside a Solid factory needs a view binding',
      );
    return tag;
  };
}

export function portFactoryComponents(
  owner: NodePath<FunctionDeclaration>,
  wrapper: IWrapper,
  rules: IHookRules,
  source: IFactoryPrinter,
): boolean {
  const tagOf = factoryTagOf(owner, source);
  const printMember = (
    site: IWrapper['returned'],
    fn: IWrapper['inner'],
    name: string,
  ) => {
    const react = new Map(rules.react);
    if (fn !== wrapper.inner) memoDerivedLocals(fn, react, true);
    const { component, helpers } = source.print({
      ...source,
      name,
      fn,
      rules: { ...rules, react },
      tagOf,
      nativePropsOf: () => null,
    });
    if (!t.isExpression(component) || helpers?.length)
      return refuse('a local Solid component needs module declarations');
    site.replaceWith(component);
  };
  owner.scope.crawl();
  for (const declaration of Object.values(owner.scope.bindings)) {
    if (!declaration.path.isVariableDeclarator()) continue;
    if (!declaration.referencePaths.some(path => path.isJSXIdentifier()))
      continue;
    const init = declaration.path.get('init');
    if (
      init.node === wrapper.returned.node ||
      !init.isExpression() ||
      !containsJsx(init.node)
    )
      continue;
    const fn = unwrapComponent(init, rules.react);
    if (fn !== null) printMember(init, fn, declaration.identifier.name);
  }
  const [props] = wrapper.inner.node.params;
  if (!t.isObjectPattern(props) && !forwardsNamedRef(wrapper)) return false;
  printMember(wrapper.returned, wrapper.inner, owner.node.id?.name ?? '');
  return true;
}
