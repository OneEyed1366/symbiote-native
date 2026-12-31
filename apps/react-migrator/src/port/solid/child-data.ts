import type { NodePath } from '@babel/traverse';
import type { Expression, JSXElement, Statement } from '@babel/types';
import {
  babelTypes as t,
  importedNameOf,
  resolveModule,
} from '../../source-graph.ts';
import { exportTarget } from '../native-views.ts';
import {
  childCallbackReferences,
  childrenMethod,
  isReactChildrenToArray,
  typeChildInputs,
  typeOpaqueReactNode,
} from '../children-calls.ts';
import type { IReadFile } from '../../source-graph.ts';
import type { IFileRun } from '../vue-sfc/statements.ts';
import type { ITemplateHost } from '../vue-sfc/template.ts';
import { refuse } from '../ledger.ts';
import {
  containsJsx,
  isComponentName,
  isHookName,
  reactCallName,
  reactImportOf,
} from '../react-shapes.ts';
import { lowerChildReads } from '../react-types.ts';
import { PORT_RUNTIME } from '../vue-sfc/runtime-names.ts';
import {
  declaredName,
  programOf,
  reactBindings,
} from '../vue-sfc/statements.ts';
import { KEY_PROP, TAG_KIND } from '../vue-sfc/template.ts';
import { renameTag, tagNameOf } from '../vue-tsx/component.ts';

type ILower = (scope: NodePath) => void;
type IKeptRun = Pick<IFileRun, 'file' | 'runtime'> &
  Pick<ITemplateHost, 'tagOf'> & {
    readFile: IReadFile;
    react: import('../react-shapes.ts').IReactBindings;
  };

export function renameHostTags(scope: NodePath, run: IKeptRun): void {
  scope.traverse({
    JSXElement({ node }) {
      const tag = run.tagOf(node.openingElement.name);
      if (tag.kind !== TAG_KIND.component) {
        refuse('a native view or a provider in a render helper: no rule yet');
      }
      if (tag.name !== tagNameOf(node)) renameTag(node, tag.name);
      node.openingElement.attributes = node.openingElement.attributes.filter(
        each => !t.isJSXAttribute(each) || each.name.name !== KEY_PROP,
      );
    },
  });
}

function drawsChildren(
  path: NodePath<Statement>,
  run: Pick<IKeptRun, 'react'>,
): boolean {
  const name = declaredName(path.node);
  if (!name || isComponentName(name) || !containsJsx(path.node)) return false;
  let readsArray = false;
  let clones = false;
  path.traverse({
    Class(cls) {
      cls.skip();
    },
    CallExpression(call) {
      if (isReactChildrenToArray(call, run.react)) readsArray = true;
      if (reactCallName(call.node, run.react) === PORT_RUNTIME.cloneElement)
        clones = true;
    },
  });
  return isHookName(name) ? readsArray : clones;
}

function sourceOf(file: string, site: NodePath, name: string) {
  const binding = site.scope.getBinding(name);
  if (!binding?.scope.path.isProgram()) return;
  const declaration = binding.path.parentPath?.node;
  if (!t.isImportDeclaration(declaration)) return { file, name };
  if (
    !binding.path.isImportSpecifier() &&
    !binding.path.isImportDefaultSpecifier()
  )
    return;
  const target = resolveModule(file, declaration.source.value);
  if (target) return { file: target, name: importedNameOf(binding.path.node) };
}

function resolveDeclaration(
  source: ReturnType<typeof sourceOf>,
  readFile: IReadFile,
) {
  const seen = new Set<string>();
  let next = source;
  while (next) {
    const { file, name } = next;
    const key = `${file}#${name}`;
    if (seen.has(key)) return;
    seen.add(key);
    const program = programOf(readFile(file));
    const statement = program
      .get('body')
      .find(each => declaredName(each.node) === name);
    if (statement) return { file, program, statement };
    const target = exportTarget(program.node.body, name);
    if (!target || !('local' in target)) return;
    next = sourceOf(file, program, target.local);
  }
}

export function readsPageData(
  site: NodePath,
  { file, readFile }: Pick<IKeptRun, 'file' | 'readFile'>,
): boolean {
  const options =
    site.isObjectProperty({ computed: false }) &&
    t.isIdentifier(site.node.key, { name: 'children' });
  const call =
    options && site.parentPath.isObjectExpression()
      ? site.parentPath.parentPath
      : site;
  if (!call.isCallExpression()) return false;
  const { callee } = call.node;
  if (!t.isIdentifier(callee) || !isHookName(callee.name)) return false;
  const hook = resolveDeclaration(sourceOf(file, call, callee.name), readFile);
  return (
    !!hook &&
    drawsChildren(hook.statement, { react: reactBindings(hook.program) })
  );
}

function isChildDataReader(
  path: NodePath<JSXElement>,
  run: IKeptRun,
  isDeferred: boolean,
): boolean {
  const { name } = path.node.openingElement;
  if (!t.isJSXIdentifier(name) || !path.node.children.length) return false;
  const component = resolveDeclaration(
    sourceOf(run.file, path, name.name),
    run.readFile,
  );
  if (!component) return false;
  const react = reactBindings(component.program);
  let reads = false;
  component.statement.traverse({
    CallExpression(call) {
      if (isDeferred) {
        const references = childCallbackReferences(
          call,
          childrenMethod(call, react),
          1,
        );
        reads ||= references.some(reference => {
          const parent = reference.parentPath;
          return (
            parent?.isMemberExpression({ computed: false }) &&
            parent.node.object === reference.node &&
            t.isIdentifier(parent.node.property, { name: 'type' })
          );
        });
      }
      reads ||= readsPageData(call, {
        file: component.file,
        readFile: run.readFile,
      });
    },
  });
  return reads;
}

export function deferred(value: Expression, run: Pick<IKeptRun, 'runtime'>) {
  run.runtime.add(PORT_RUNTIME.drawNode);
  return t.callExpression(t.identifier(PORT_RUNTIME.drawNode), [
    t.arrowFunctionExpression([], value),
  ]);
}

function wrapResult(value: Expression, run: IKeptRun): Expression {
  if (!t.isObjectExpression(value)) return deferred(value, run);
  for (const member of value.properties) {
    if (!t.isObjectProperty(member) || !t.isExpression(member.value)) continue;
    if (!t.isFunction(member.value) && containsJsx(member.value))
      member.value = deferred(member.value, run);
  }
  return value;
}

const PARAM_KIND = 'param';

// До проверки `isValidElement` значением может быть и описание ещё не созданного узла
function typeGuardedChildren(
  statement: NodePath<Statement>,
  run: IKeptRun,
): void {
  statement.traverse({
    CallExpression(path) {
      if (reactCallName(path.node, run.react) !== PORT_RUNTIME.isValidElement)
        return;
      const fn = path.getFunctionParent();
      const returnType = fn?.node.returnType;
      if (
        !t.isTSTypeAnnotation(returnType) ||
        !t.isTSTypePredicate(returnType.typeAnnotation)
      )
        return;
      const child = path.node.arguments[0];
      if (!t.isIdentifier(child)) return;
      const binding = path.scope.getBinding(child.name);
      if (binding?.kind === PARAM_KIND && binding.path.isIdentifier())
        typeOpaqueReactNode(binding.path);
    },
    ConditionalExpression(path) {
      const { test, consequent } = path.node;
      if (!t.isCallExpression(test) || !t.isIdentifier(test.callee)) return;
      if (
        reactImportOf(path, test.callee.name, run.react) !==
        PORT_RUNTIME.isValidElement
      )
        return;
      const [child] = test.arguments;
      if (!t.isIdentifier(child) || !t.isMemberExpression(consequent)) return;
      if (!t.isIdentifier(consequent.object, { name: child.name })) return;
      const binding = path.scope.getBinding(child.name);
      if (
        binding?.kind !== PARAM_KIND ||
        !binding.path.isIdentifier() ||
        binding.referencePaths.length !== 2
      )
        return;
      typeOpaqueReactNode(binding.path);
    },
  });
}

export function lowerDrawnHook(
  statement: NodePath<Statement>,
  run: IKeptRun,
): boolean {
  if (!containsJsx(statement.node)) {
    typeGuardedChildren(statement, run);
    return false;
  }
  const name = declaredName(statement.node);
  if (name === '' || isComponentName(name)) return false;
  typeChildInputs(statement, run.react);
  if (!isHookName(name) || !drawsChildren(statement, run)) return false;
  lowerChildReads(statement, { ...run, reactivity: { hasChildReads: true } });
  return true;
}

// Отделяем `throw null` от способа регистрации, т.к. Solid читает детей в момент вызова
function staticRender(site: NodePath<Statement>) {
  const item = site.isExportNamedDeclaration()
    ? site.node.declaration
    : site.node;
  if (
    !t.isClassDeclaration(item) ||
    !item.extra?.staticChild ||
    item.body.body.length !== 1
  )
    return;
  const [render] = item.body.body;
  if (
    !t.isClassMethod(render, { static: false, computed: false }) ||
    !t.isIdentifier(render.key, { name: 'render' })
  )
    return;
  const [step] = render.body.body;
  if (
    render.body.body.length !== 1 ||
    !t.isThrowStatement(step) ||
    !t.isNullLiteral(step.argument)
  )
    return;
  return { item, render };
}

function lowerStaticChild(
  site: NodePath<Statement>,
  run: IKeptRun,
  isDeferred: boolean,
): void {
  const child = staticRender(site);
  if (!child) return;
  const { item, render } = child;
  if (!isDeferred) {
    render.body.body = [t.returnStatement(t.nullLiteral())];
    render.body.extra = { ...render.body.extra, requiresReader: true };
    const binding = item.id && site.scope.getBinding(item.id.name);
    for (const ref of binding?.referencePaths ?? []) {
      if (ref.isJSXIdentifier())
        ref.node.extra = { ...ref.node.extra, requiresReader: true };
    }
    return;
  }
  const props = t.memberExpression(t.thisExpression(), t.identifier('props'));
  const fallback = t.arrowFunctionExpression([], render.body);
  const read = t.callExpression(t.identifier(PORT_RUNTIME.asChild), [
    props,
    fallback,
  ]);
  render.body = t.blockStatement([t.returnStatement(read)]);
  run.runtime.add(PORT_RUNTIME.asChild);
}

export function lowerSolidData(
  statement: NodePath<Statement>,
  run: IKeptRun,
  lower: ILower,
): boolean {
  if (!containsJsx(statement.node)) {
    lowerStaticChild(statement, run, true);
    typeGuardedChildren(statement, run);
    return false;
  }
  if (drawsChildren(statement, run)) {
    statement.traverse({
      Function(path) {
        path.skip();
        const body = path.node.body;
        if (t.isExpression(body)) path.node.body = wrapResult(body, run);
        if (!t.isBlockStatement(body)) return;
        const last = body.body.at(-1);
        if (t.isReturnStatement(last) && last.argument)
          last.argument = wrapResult(last.argument, run);
      },
    });
    lower(statement);
    if (isHookName(declaredName(statement.node))) {
      lowerChildReads(statement, {
        ...run,
        reactivity: { hasChildReads: true },
      });
    }
    return true;
  }
  lowerPageInputs(statement, run, lower, true);
  return false;
}

export function lowerPageInputs(
  statement: NodePath<Statement>,
  run: IKeptRun,
  lower: ILower,
  isDeferred = false,
): void {
  if (!isDeferred) lowerStaticChild(statement, run, false);
  statement.traverse({
    JSXElement(path) {
      if (!isChildDataReader(path, run, isDeferred)) return;
      const children = t.react
        .buildChildren(path.node)
        .filter(each => t.isExpression(each));
      const value =
        children.length === 1 ? children[0] : t.arrayExpression(children);
      const content = t.jsxExpressionContainer(
        isDeferred ? deferred(value, run) : value,
      );
      path.node.children = [content];
      lower(path.get('children')[0]);
      if (!isDeferred) {
        path.node.children = [];
        if (t.isExpression(content.expression))
          content.expression.extra = {
            ...content.expression.extra,
            pageItems: true,
          };
        const { attributes } = path.node.openingElement;
        attributes.push(t.jsxAttribute(t.jsxIdentifier('children'), content));
      }
      path.skip();
    },
  });
}
