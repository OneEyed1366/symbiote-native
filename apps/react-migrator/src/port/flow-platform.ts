import type { NodePath } from '@babel/traverse';
import type {
  CallExpression,
  ClassDeclaration,
  File,
  JSXSpreadAttribute,
  Program,
  TSType,
} from '@babel/types';
import {
  babelTypes as t,
  parseSource,
  platformFilesOf,
  traverse,
} from '../source-graph.ts';
import { optionalPropType } from './codegen.ts';
import { argumentFields } from './flow-native-options.ts';
import {
  reactBindings,
  reactTypeName,
  thisMemberName,
  unwrapComponent,
} from './react-shapes.ts';
import { refValueOf } from './vue-sfc/template.ts';
import { relativeImport } from './flow-color-inputs.ts';

function platformTarget(path: NodePath, file: string, name: string) {
  const imported = relativeImport(path, file, name);
  if (!imported?.binding.isImportDefaultSpecifier()) return [];
  return platformFilesOf(imported.target);
}

function forwardedDefaults(path: NodePath<JSXSpreadAttribute>, file: string) {
  if (thisMemberName(path.node.argument) !== 'props') return;
  const opening = path.parentPath.node;
  if (!t.isJSXOpeningElement(opening) || !t.isJSXIdentifier(opening.name))
    return;
  const variants = platformTarget(path, file, opening.name.name);
  if (!variants.length) return;
  const owner = path.findParent(parent => parent.isClassDeclaration());
  if (!owner?.isClassDeclaration()) return;
  const { body } = owner.node;
  const field = body.body.find(
    node =>
      t.isClassProperty(node, { static: true }) &&
      t.isIdentifier(node.key, { name: 'defaultProps' }),
  );
  if (!t.isClassProperty(field) || !t.isObjectExpression(field.value)) return;
  const names = field.value.properties.flatMap(prop =>
    t.isObjectProperty(prop, { computed: false }) && t.isIdentifier(prop.key)
      ? [prop.key.name]
      : [],
  );
  return { variants, names };
}

function defaultInput(program: NodePath<Program>) {
  const exported = program
    .get('body')
    .find(item => item.isExportDefaultDeclaration());
  if (!exported?.isExportDefaultDeclaration()) return;
  const declaration = exported.get('declaration');
  if (declaration.isFunctionDeclaration()) return declaration.node.params[0];
  if (!declaration.isIdentifier()) return;
  const binding = program.scope.getBinding(declaration.node.name)?.path;
  if (binding?.isFunctionDeclaration()) return binding.node.params[0];
  if (!binding?.isVariableDeclarator()) return;
  const init = binding.get('init');
  if (init.isExpression())
    return unwrapComponent(init, reactBindings(program))?.node.params[0];
}

function forwardedInput(
  type: TSType,
  program: NodePath<Program>,
  defaults: Set<string>,
) {
  const missing = new Set(defaults);
  const react = reactBindings(program, true);
  for (const field of argumentFields(type, program.node)) {
    if (!t.isTSPropertySignature(field) || !t.isIdentifier(field.key)) continue;
    missing.delete(field.key.name);
    const value = field.typeAnnotation?.typeAnnotation;
    const nullable =
      t.isTSUnionType(value) &&
      value.types.some(part => t.isTSUndefinedKeyword(part));
    const isSlot =
      field.key.name === 'children' &&
      t.isTSTypeReference(value) &&
      reactTypeName(value, react) === 'ReactNode';
    if (nullable || isSlot) field.optional = true;
  }
  const extra = [...missing].map(name =>
    optionalPropType(name, t.tsUnknownKeyword()),
  );
  return extra.length ? t.tsIntersectionType([type, ...extra]) : type;
}

// Отбираем поля по JSX, чтобы не менять типы остальных ссылок класса
function platformFields(owner: NodePath<ClassDeclaration>, file: string) {
  const refs = new Map<string, CallExpression>();
  const fields = owner.node.body.body;
  owner.traverse({
    Class(path) {
      path.skip();
    },
    JSXElement(path) {
      const tag = path.node.openingElement.name;
      const key = thisMemberName(refValueOf(path.node));
      if (!key || !t.isJSXIdentifier(tag)) return;
      if (platformTarget(path, file, tag.name).length !== 1) return;
      const field = fields.find(
        member =>
          t.isClassProperty(member) &&
          t.isIdentifier(member.key, { name: key }),
      );
      if (
        !t.isClassProperty(field) ||
        !t.isTSTypeAnnotation(field.typeAnnotation)
      )
        return;
      const type = field.typeAnnotation.typeAnnotation;
      if (
        !t.isTSTypeReference(type) ||
        !t.isTSAnyKeyword(type.typeParameters?.params[0])
      )
        return;
      if (
        !t.isTSQualifiedName(type.typeName) ||
        type.typeName.right.name !== 'ElementRef'
      )
        return;
      const init = field.value;
      if (
        t.isCallExpression(init) &&
        t.matchesPattern(init.callee, 'React.createRef')
      )
        refs.set(key, init);
    },
  });
  return refs;
}

// Метод есть у платформенного компонента, но не у заглушки из соседнего файла
function platformRefs(file: string, ast: File) {
  let name: string | undefined;
  traverse(ast, {
    ClassDeclaration(owner) {
      const refs = platformFields(owner, file);
      if (!refs.size) return;
      owner.traverse({
        Class(path) {
          path.skip();
        },
        OptionalCallExpression(path) {
          const call = path.node;
          if (
            !path.parentPath.isExpressionStatement() ||
            call.arguments.length ||
            call.optional
          )
            return;
          const { callee } = call;
          if (
            !t.isOptionalMemberExpression(callee, { computed: false }) ||
            !t.isIdentifier(callee.property)
          )
            return;
          const current = callee.object;
          if (
            !t.isMemberExpression(current, { computed: false }) ||
            !t.isIdentifier(current.property, { name: 'current' })
          )
            return;
          const key = thisMemberName(current.object);
          if (!key || !refs.has(key)) return;
          const init = refs.get(key);
          if (!init) return;
          init.typeParameters ??= t.tsTypeParameterInstantiation([
            t.tsUnknownKeyword(),
          ]);
          name ??= path.scope
            .getProgramParent()
            .generateUid('invokePlatformRef');
          path.replaceWith(
            t.callExpression(t.identifier(name), [
              current,
              t.stringLiteral(callee.property.name),
            ]),
          );
        },
      });
    },
  });
  if (!name) return;
  const helper = parseSource(
    `function ${name}(node: unknown, key: string) {
    if (node == null) return;
    if (typeof node !== 'object' && typeof node !== 'function') throw new TypeError(key);
    const method: unknown = Reflect.get(node, key);
    if (typeof method !== 'function') throw new TypeError(key);
    Reflect.apply(method, node, []);
  }`,
    'ref.ts',
  );
  ast.program.body.push(...helper.program.body);
}

export function platformInputs() {
  const defaults = new Map<string, Set<string>>();
  function collect(path: NodePath<JSXSpreadAttribute>, file: string) {
    const forwarded = forwardedDefaults(path, file);
    if (!forwarded) return;
    for (const variant of forwarded.variants) {
      const keys = defaults.get(variant) ?? new Set<string>();
      forwarded.names.forEach(name => keys.add(name));
      defaults.set(variant, keys);
    }
  }
  function apply(file: string, ast: File) {
    platformRefs(file, ast);
    const names = defaults.get(file);
    if (!names) return;
    traverse(ast, {
      Program(path) {
        path.stop();
        const input = defaultInput(path);
        if (
          !t.isIdentifier(input) ||
          !t.isTSTypeAnnotation(input.typeAnnotation)
        )
          return;
        const annotation = input.typeAnnotation;
        annotation.typeAnnotation = forwardedInput(
          annotation.typeAnnotation,
          path,
          names,
        );
      },
    });
  }
  return { collect, apply };
}
