import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  ExportDefaultDeclaration,
  Program,
  TSType,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import { extendsReactComponent } from '../class-components.ts';
import { forwardedFields } from '../codegen.ts';
import {
  isComponentName,
  REACT_MODULE,
  REACT_API,
  reactCallName,
  thisMemberName,
  type IReactBindings,
} from '../react-shapes.ts';
import { CHILDREN_PROP, REF_PROP } from '../vue-sfc/component.ts';

export function classInputs(
  path: NodePath<ClassDeclaration>,
  react: IReactBindings,
  source = REACT_MODULE,
) {
  const params = path.node.superTypeParameters;
  if (
    !t.isTSTypeParameterInstantiation(params) ||
    !extendsReactComponent(path.node.superClass, react)
  )
    return;
  const [own] = params.params;
  if (!t.isTSTypeReference(own)) return;
  const constraints: TSType[] = [];
  path.traverse({
    JSXSpreadAttribute(spread) {
      if (thisMemberName(spread.node.argument) !== 'props') return;
      const opening = spread.parentPath;
      if (
        !opening.isJSXOpeningElement() ||
        !t.isJSXIdentifier(opening.node.name)
      )
        return;
      const { name } = opening.node.name;
      if (!spread.scope.getBinding(name)?.path.isImportDefaultSpecifier())
        return;
      const excluded: string[] = [CHILDREN_PROP, REF_PROP];
      for (const field of opening.node.attributes.slice(
        Number(spread.key) + 1,
      )) {
        if (!t.isJSXAttribute(field) || !t.isJSXIdentifier(field.name)) return;
        excluded.push(field.name.name);
      }
      constraints.push(forwardedFields(own, source, name, excluded));
    },
  });
  if (constraints.length)
    params.params[0] = t.tsIntersectionType([own, ...constraints]);
}

function exportedStatic(
  path: NodePath<ExportDefaultDeclaration>,
  react: IReactBindings,
) {
  const component = path.node.declaration;
  if (!t.isIdentifier(component) || path.scope.getBinding('Object')) return;
  const binding = path.scope.getBinding(component.name)?.path;
  if (
    !binding?.isVariableDeclarator() ||
    !t.isCallExpression(binding.node.init)
  )
    return;
  if (reactCallName(binding.node.init, react) !== REACT_API.forwardRef) return;
  const previous = path.getPrevSibling();
  if (!previous.isExpressionStatement()) return;
  const assignment = previous.node.expression;
  if (!t.isAssignmentExpression(assignment, { operator: '=' })) return;
  const { left, right } = assignment;
  if (
    !t.isMemberExpression(left, { computed: false }) ||
    !t.isIdentifier(left.property)
  )
    return;
  if (
    !t.isIdentifier(left.object, { name: component.name }) ||
    !isComponentName(left.property.name)
  )
    return;
  const fields = t.objectExpression([t.objectProperty(left.property, right)]);
  const assign = t.memberExpression(
    t.identifier('Object'),
    t.identifier('assign'),
  );
  previous.remove();
  path.node.declaration = t.callExpression(assign, [component, fields]);
}

export function flowComponents(
  program: NodePath<Program>,
  react: IReactBindings,
) {
  program.traverse({
    ClassDeclaration(path) {
      classInputs(path, react);
    },
    ExportDefaultDeclaration(path) {
      const exported = path.node.declaration;
      const fn = t.isIdentifier(exported)
        ? path.scope.getBinding(exported.name)?.path.node
        : exported;
      const ignoresProps =
        t.isFunctionDeclaration(fn) &&
        fn.id &&
        isComponentName(fn.id.name) &&
        !fn.params.length;
      if (ignoresProps) {
        const props = path.scope.generateUidIdentifier('props');
        const args = t.tsTypeParameterInstantiation([
          t.tsStringKeyword(),
          t.tsUnknownKeyword(),
        ]);
        props.typeAnnotation = t.tsTypeAnnotation(
          t.tsTypeReference(t.identifier('Record'), args),
        );
        props.optional = true;
        fn.params.push(props);
      }
      exportedStatic(path, react);
    },
  });
}
