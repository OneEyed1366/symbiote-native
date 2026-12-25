import { parse, parseExpression } from '@babel/parser';
import type { NodePath, Scope } from '@babel/traverse';
import type {
  BlockStatement,
  Expression,
  JSXAttribute,
  ReturnStatement,
} from '@babel/types';
import { babelTypes as t, importedNameOf } from '../../source-graph.ts';
import { isHookName, REACT_API, REACT_MODULE } from '../react-shapes.ts';
import { boundName, type IProps } from './component-props.ts';
import { hookNameOf, PORT_RUNTIME } from './hooks.ts';
import type { IHookRules } from './hooks.ts';
import { VUE_API } from './runtime-names.ts';
import { isHostTag, isRefAttribute, TAG_KIND } from './template.ts';
import type { ITemplateHost } from './template.ts';

type ITagOf = ITemplateHost['tagOf'];

function isAnimatedComponent(scope: Scope, tag: string): boolean {
  const declaration = scope.getBinding(tag)?.path.node;
  if (
    !t.isVariableDeclarator(declaration) ||
    !t.isCallExpression(declaration.init)
  ) {
    return false;
  }
  const { callee } = declaration.init;
  return (
    t.isMemberExpression(callee, { computed: false }) &&
    t.isIdentifier(callee.property, { name: 'createAnimatedComponent' })
  );
}

export function componentRefBinder(waitForCommit = false): Expression {
  return parseExpression(
    `(() => {
      let release: (() => void) | undefined;
      let attached: unknown;
      let current: unknown;
      return (ref: unknown) => (value: unknown) => {
        const raw =
          value && typeof value === 'object' && '$el' in value
            ? value.$el
            : value;
        const node = ${PORT_RUNTIME.hostInstance}(raw) ?? undefined;
        if (node === current && ref === attached) return;
        release?.();
        release = undefined;
        current = node;
        attached = ref;
        if (!node || !ref) return;
        if (typeof ref === 'function') {
          const deliver = (host: unknown) => {
            const cleanup: unknown = Reflect.apply(ref, undefined, [host]);
            release = () => {
              if (typeof cleanup === 'function') cleanup();
              else Reflect.apply(ref, undefined, [null]);
            };
          };
          ${
            waitForCommit
              ? 'const pending = ' +
                PORT_RUNTIME.committedRef +
                '(deliver); release = () => { pending.current = null; }; pending.current = node;'
              : 'deliver(node);'
          }
        } else if (typeof ref === 'object' && 'current' in ref) {
          ref.current = node;
          release = () => {
            ref.current = null;
          };
        }
      };
    })()`,
    { plugins: ['typescript'] },
  );
}

function lowerAnimatedRef(
  path: NodePath<JSXAttribute>,
  name: string,
  rules: IHookRules,
  rewritten: Set<string>,
): boolean {
  const declarator = path.scope.getBinding(name)?.path;
  if (!declarator?.isVariableDeclarator()) return false;
  const init = declarator.node.init;
  if (
    !t.isCallExpression(init) ||
    hookNameOf(init, rules) !== REACT_API.useRef
  ) {
    return false;
  }
  const key = `${name}Child`;
  path.node.value = t.stringLiteral(key);
  if (rewritten.has(name)) return true;
  rewritten.add(name);
  const template = path.scope.generateUid(`${name}Template`);
  rules.vueApis.add(VUE_API.useTemplateRef);
  rules.runtime.add(PORT_RUNTIME.hostInstance);
  const made = parse(
    `const ${template} = ${VUE_API.useTemplateRef}<{ $el?: unknown }>('${key}');`,
    { sourceType: 'module', plugins: ['typescript'] },
  ).program.body;
  declarator.parentPath.insertBefore(made);
  declarator.node.init = parseExpression(
    `{
      get current() {
        const target = ${template}.value;
        return ${PORT_RUNTIME.hostInstance}(
          target && typeof target === 'object' && '$el' in target ? target.$el : target,
        ) ?? null;
      },
    }`,
    { plugins: ['typescript'] },
  );
  return true;
}

function lowerPropRef(input: {
  path: NodePath<JSXAttribute>;
  name: string;
  returned: NodePath<ReturnStatement>;
  rules: IHookRules;
  rewritten: Set<string>;
}): void {
  const { path, name, returned, rules, rewritten } = input;
  const key = `${name}Child`;
  path.node.value = t.stringLiteral(key);
  if (rewritten.has(name)) return;
  rewritten.add(name);
  const template = path.scope.generateUid(`${name}Template`);
  const bind = path.scope.generateUid(`bind${name}`);
  rules.vueApis.add(VUE_API.useTemplateRef);
  rules.runtime.add(PORT_RUNTIME.hostInstance);
  rules.runtime.add(PORT_RUNTIME.effect);
  const setupTemplate = parse(
    `const ${template} = ${VUE_API.useTemplateRef}<{ $el?: unknown }>('${key}');`,
    { sourceType: 'module', plugins: ['typescript'] },
  ).program.body;
  const setupBinder = t.variableDeclaration('const', [
    t.variableDeclarator(t.identifier(bind), componentRefBinder()),
  ]);
  const syncEffect = parse(
    [
      `${PORT_RUNTIME.effect}(() => {`,
      `  ${bind}(${name})(${template}.value);`,
      `}, [() => ${name}, () => ${template}.value]);`,
      `${PORT_RUNTIME.effect}(() => () => { ${bind}(undefined)(null); }, []);`,
    ].join('\n'),
    { sourceType: 'module', plugins: ['typescript'] },
  ).program.body;
  returned.insertBefore([...setupTemplate, setupBinder, ...syncEffect]);
}

export function isHookResult(
  path: NodePath<JSXAttribute>,
  value: Expression,
): boolean {
  if (!t.isIdentifier(value)) return false;
  const binding = path.scope.getBinding(value.name);
  if (!binding?.constant) return false;
  const declaration = binding.path.node;
  if (!t.isVariableDeclarator(declaration)) return false;
  const { id, init } = declaration;
  if (!t.isIdentifier(id) || !t.isCallExpression(init)) return false;
  const { callee } = init;
  if (!t.isIdentifier(callee) || !isHookName(callee.name)) return false;
  const hook = binding.scope.getBinding(callee.name)?.path;
  if (!hook) return false;
  const { node, parent } = hook;
  if (!t.isImportDeclaration(parent)) return false;
  if (!t.isImportSpecifier(node) && !t.isImportDefaultSpecifier(node)) {
    return false;
  }
  return (
    parent.source.value !== REACT_MODULE ||
    importedNameOf(node) !== REACT_API.useRef
  );
}

export function isHandlelessHookRef(
  path: NodePath<JSXAttribute>,
  name: string,
  tagOf: ITagOf,
): boolean {
  const element = path.parentPath.parentPath?.node;
  if (!t.isJSXElement(element)) return false;
  const tag = tagOf(element.openingElement.name);
  if (tag.kind !== TAG_KIND.component || tag.hasHandle || isHostTag(tag))
    return false;
  return isHookResult(path, t.identifier(name));
}

// Rewrites Vue SFC refs on child components without handles to `useTemplateRef`
export function lowerVueComponentRefs(
  site: {
    body: NodePath<BlockStatement>;
    returned: NodePath<ReturnStatement>;
    props: { refName: string | null; kept?: IProps['kept'] };
  },
  rules: IHookRules,
  tagOf: ITagOf,
): void {
  const propNames = new Set(
    (site.props.kept ?? []).flatMap(each =>
      t.isObjectProperty(each) ? [boundName(each)] : [],
    ),
  );
  const rewritten = new Set<string>();
  site.body.traverse({
    JSXAttribute(path) {
      if (!isRefAttribute(path.node)) return;
      const { value } = path.node;
      const target = t.isJSXExpressionContainer(value)
        ? value.expression
        : null;
      const element = path.parentPath.parentPath?.node;
      if (!t.isIdentifier(target) || !t.isJSXElement(element)) return;
      if (target.name === site.props.refName) return;
      const tag = tagOf(element.openingElement.name);
      if (tag.kind !== TAG_KIND.component || tag.hasHandle || isHostTag(tag))
        return;
      if (
        isAnimatedComponent(path.scope, tag.name) &&
        lowerAnimatedRef(path, target.name, rules, rewritten)
      ) {
        return;
      }
      if (propNames.has(target.name) || isHookResult(path, target)) {
        lowerPropRef({
          path,
          name: target.name,
          returned: site.returned,
          rules,
          rewritten,
        });
      }
    },
  });
}
