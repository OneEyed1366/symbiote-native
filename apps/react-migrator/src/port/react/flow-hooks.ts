import type { NodePath } from '@babel/traverse';
import type { CallExpression, Program } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import {
  REACT_API,
  REACT_MODULE,
  reactCallName,
  reactImportOf,
  thisMemberName,
  type IReactBindings,
} from '../react-shapes.ts';
import { importedType } from '../codegen.ts';
import { hostNodeType, reactTypeName } from '../react-types.ts';
import { namedTypes, typeDeclarationOf } from '../vue-sfc/sfc-imports.ts';
import { refValueOf } from '../vue-sfc/template.ts';
import type { JSXElement } from '@babel/types';

function importedHook(path: NodePath<CallExpression>, react: IReactBindings) {
  const { callee } = path.node;
  const local = t.isMemberExpression(callee) ? callee.object : callee;
  if (!t.isIdentifier(local) || !reactImportOf(path, local.name, react))
    return null;
  return reactCallName(path.node, react);
}

// Зависимости читаются до вызова эффекта, поэтому соседний `useMemo` нужен раньше
function orderLayout(path: NodePath<CallExpression>, react: IReactBindings) {
  const statement = path.parentPath;
  if (!statement.isExpressionStatement() || !statement.inList) return;
  const [, deps] = path.node.arguments;
  if (!t.isArrayExpression(deps)) return;
  const next = statement.getNextSibling();
  if (
    !next.isVariableDeclaration({ kind: 'const' }) ||
    next.node.declarations.length !== 1
  )
    return;
  const [declaration] = next.get('declarations');
  const init = declaration.get('init');
  if (
    !init.isCallExpression() ||
    importedHook(init, react) !== REACT_API.useMemo
  )
    return;
  const hasMemoDependency = deps.elements.some(
    dep =>
      t.isIdentifier(dep) &&
      path.scope.getBinding(dep.name)?.path === declaration,
  );
  if (!hasMemoDependency) return;
  const memo = next.node;
  next.remove();
  statement.insertBefore(memo);
}

export function nativeFlowRef(
  path: NodePath<JSXElement>,
  react: IReactBindings,
  adapter: string,
): void {
  const ref = refValueOf(path.node);
  if (!t.isIdentifier(ref)) return;
  const binding = path.scope.getBinding(ref.name);
  if (!binding?.constant || !binding.path.isVariableDeclarator()) return;
  const call = binding.path.get('init');
  if (
    !call.isCallExpression() ||
    call.node.typeParameters ||
    importedHook(call, react) !== REACT_API.useRef
  )
    return;
  if (!t.isNullLiteral(call.node.arguments[0])) return;
  call.node.typeParameters = t.tsTypeParameterInstantiation([
    hostNodeType(adapter),
  ]);
}

function looseElementRef(
  type: import('@babel/types').ClassProperty['typeAnnotation'],
  react: IReactBindings,
) {
  if (!t.isTSTypeAnnotation(type) || !t.isTSTypeReference(type.typeAnnotation))
    return false;
  // Выводим тип из JSX только для `ElementRef<any>`, чтобы сохранить явные типы
  const annotation = type.typeAnnotation;
  return (
    reactTypeName(annotation, react) === 'ElementRef' &&
    t.isTSAnyKeyword(annotation.typeParameters?.params[0])
  );
}

function classRef(path: NodePath<JSXElement>, react: IReactBindings) {
  const ref = refValueOf(path.node);
  const tag = path.node.openingElement.name;
  if (!ref || !t.isJSXIdentifier(tag)) return;
  const name = thisMemberName(ref);
  if (!name) return;
  const owner = path.findParent(parent => parent.isClassDeclaration());
  if (!owner?.isClassDeclaration()) return;
  const field = owner
    .get('body')
    .get('body')
    .find(
      part => part.isClassProperty() && t.isIdentifier(part.node.key, { name }),
    );
  if (!field?.isClassProperty()) return;
  if (!looseElementRef(field.node.typeAnnotation, react)) return;
  const call = field.get('value');
  if (!call.isCallExpression() || importedHook(call, react) !== 'createRef')
    return;
  const handle = importedType(
    REACT_MODULE,
    'ComponentRef',
    t.tsTypeQuery(t.identifier(tag.name)),
  );
  call.node.typeParameters = t.tsTypeParameterInstantiation([handle]);
  delete field.node.typeAnnotation;
}

function imperativeMethods(path: NodePath<CallExpression>) {
  const [ref, factory] = path.node.arguments;
  if (!t.isIdentifier(ref) || !t.isArrowFunctionExpression(factory)) return;
  const body = factory.body;
  const last = t.isBlockStatement(body) ? body.body.at(-1) : body;
  const result = t.isReturnStatement(last) ? last.argument : last;
  if (!t.isObjectExpression(result)) return;
  const members = [];
  for (const prop of result.properties) {
    if (!t.isObjectProperty(prop) || prop.computed || !t.isIdentifier(prop.key))
      return;
    if (!t.isArrowFunctionExpression(prop.value) || prop.value.params.length)
      return;
    members.push(
      t.tsMethodSignature(
        t.cloneNode(prop.key),
        null,
        [],
        t.tsTypeAnnotation(t.tsVoidKeyword()),
      ),
    );
  }
  return { ref, handle: t.tsTypeLiteral(members) };
}

function forwardHandle(path: NodePath<CallExpression>, react: IReactBindings) {
  const props = path.node.typeParameters?.params;
  const [render] = path.node.arguments;
  if (props?.length !== 1 || !t.isIdentifier(render)) return;
  const fn = path.scope.getBinding(render.name)?.path;
  if (!fn?.isFunctionDeclaration()) return;
  const [input, ref] = fn.node.params;
  if (
    !t.isIdentifier(input) ||
    !t.isIdentifier(ref) ||
    !t.isTSTypeAnnotation(input.typeAnnotation)
  )
    return;
  if (!t.isNodesEquivalent(input.typeAnnotation.typeAnnotation, props[0]))
    return;
  fn.traverse({
    CallExpression(call) {
      if (
        call.getFunctionParent() !== fn ||
        importedHook(call, react) !== REACT_API.useImperativeHandle
      )
        return;
      const item = imperativeMethods(call);
      if (!item || call.scope.getBinding(item.ref.name)?.identifier !== ref)
        return;
      const previous = ref.typeAnnotation;
      props.unshift(item.handle);
      ref.typeAnnotation = t.tsTypeAnnotation(
        importedType(REACT_MODULE, 'ForwardedRef', t.cloneNode(item.handle)),
      );
      const program = path.scope.getProgramParent().path;
      if (!program.isProgram() || !t.isTSTypeAnnotation(previous)) return;
      const type = previous.typeAnnotation;
      if (!t.isTSTypeReference(type) || !t.isIdentifier(type.typeName)) return;
      const alias = typeDeclarationOf(program, type.typeName.name);
      if (
        alias?.isTSTypeAliasDeclaration() &&
        !namedTypes(program.node).has(type.typeName.name)
      )
        alias.remove();
    },
  });
}

export function lowerFlowHooks(
  program: NodePath<Program>,
  react: IReactBindings,
): void {
  program.traverse({
    JSXElement(path) {
      classRef(path, react);
    },
    TSTypeReference(path) {
      if (reactTypeName(path.node, react) !== 'RefSetter') return;
      const { typeName } = path.node;
      if (t.isTSQualifiedName(typeName)) typeName.right = t.identifier('Ref');
    },
    CallExpression(path) {
      const name = importedHook(path, react);
      if (name === REACT_API.forwardRef) forwardHandle(path, react);
      if (name === REACT_API.useLayoutEffect) orderLayout(path, react);
      if (name !== REACT_API.useEffect && name !== REACT_API.useLayoutEffect)
        return;
      const [effect] = path.node.arguments;
      if (
        !t.isArrowFunctionExpression(effect) &&
        !t.isFunctionExpression(effect)
      )
        return;
      const last = t.isBlockStatement(effect.body)
        ? effect.body.body.at(-1)
        : effect.body;
      const cleanup = t.isReturnStatement(last) ? last.argument : last;
      if (
        !t.isArrowFunctionExpression(cleanup) ||
        !t.isCallExpression(cleanup.body)
      )
        return;
      cleanup.body = t.blockStatement([t.expressionStatement(cleanup.body)]);
    },
  });
  program.scope.crawl();
}
