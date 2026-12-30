import type { NodePath } from '@babel/traverse';
import type { BinaryExpression, Program } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { retargetAnimatedTypes } from './animated-types.ts';
import { importedType } from './codegen.ts';
import { narrowLayoutReads } from './layout-event.ts';
import { isFindNodeHandleParam } from './native-element-ref.ts';
import { importedTypeName } from './open-types.ts';
import {
  isNativeImport,
  lowerImageAssets,
  stringifyPlatformVersion,
} from './native-value-imports.ts';
import { forwardResponderEventTypes } from './responder-event-types.ts';

const TEXT_INPUT_STATE = 'TextInputState';

function lowerTextInputState(
  program: NodePath<Program>,
  adapter: string,
): void {
  let localName: string | null = null;
  program.traverse({
    MemberExpression(path) {
      if (path.node.computed) return;
      const { object, property } = path.node;
      if (
        !t.isIdentifier(object) ||
        !t.isIdentifier(property, { name: 'State' }) ||
        !isNativeImport(path.scope, object.name, 'TextInput')
      )
        return;
      localName ??= program.scope.hasBinding(TEXT_INPUT_STATE)
        ? program.scope.generateUid(TEXT_INPUT_STATE)
        : TEXT_INPUT_STATE;
      path.replaceWith(t.identifier(localName));
    },
  });
  if (localName === null) return;
  program.unshiftContainer(
    'body',
    t.importDeclaration(
      [
        t.importSpecifier(
          t.identifier(localName),
          t.identifier(TEXT_INPUT_STATE),
        ),
      ],
      t.stringLiteral(adapter),
    ),
  );
  program.scope.crawl();
}

// RN uses `symbol` for opaque colors; Symbiote uses `IOpaqueColorValue` objects
function isProcessColorBinding(
  path: NodePath<BinaryExpression>,
  name: string,
): boolean {
  const declarator = path.scope.getBinding(name)?.path;
  if (!declarator?.isVariableDeclarator()) return false;
  const { init } = declarator.node;
  return (
    t.isCallExpression(init) &&
    t.isIdentifier(init.callee) &&
    isNativeImport(declarator.scope, init.callee.name, 'processColor')
  );
}

function narrowOpaqueColorGuards(program: NodePath<Program>): void {
  program.traverse({
    BinaryExpression(path) {
      const { operator, left, right } = path.node;
      if (operator !== '===' && operator !== '!==') return;
      if (
        !t.isUnaryExpression(left, { operator: 'typeof' }) ||
        !t.isIdentifier(left.argument) ||
        !t.isStringLiteral(right, { value: 'symbol' })
      ) {
        return;
      }
      if (!isProcessColorBinding(path, left.argument.name)) return;
      const isObject = t.binaryExpression(
        operator,
        t.unaryExpression('typeof', t.cloneNode(left.argument)),
        t.stringLiteral('object'),
      );
      path.replaceWith(
        t.logicalExpression(
          operator === '===' ? '||' : '&&',
          t.cloneNode(path.node),
          isObject,
        ),
      );
      path.skip();
    },
  });
}

export function includeNativeRefAliases(
  program: NodePath<Program>,
  adapter: string,
): void {
  program.traverse({
    TSTypeReference(path) {
      if (
        !t.isIdentifier(path.node.typeName) ||
        !isFindNodeHandleParam(path, adapter)
      )
        return;
      const name = path.node.typeName.name;
      for (const statement of program.node.body) {
        const decl = t.isExportNamedDeclaration(statement)
          ? statement.declaration
          : statement;
        if (!t.isTSTypeAliasDeclaration(decl) || decl.id.name !== name)
          continue;
        const type = decl.typeAnnotation;
        if (!t.isTSTypeReference(type)) continue;
        if (!t.isTSQualifiedName(type.typeName)) continue;
        if (!t.isIdentifier(type.typeName.left, { name: 'React' })) continue;
        if (!t.isIdentifier(type.typeName.right, { name: 'Component' }))
          continue;
        decl.typeAnnotation = importedType(adapter, 'IHostInstance');
      }
    },
  });
}

// These reads still need their original React Native bindings
export function lowerNativeReferences(
  program: NodePath<Program>,
  adapter: string,
): void {
  program.traverse({
    TSTypeReference(path) {
      if (importedTypeName(path, 'react-native') !== 'FlatList') return;
      path.replaceWith(importedType(adapter, 'IFlatListHandle'));
    },
  });
  lowerTextInputState(program, adapter);
  retargetAnimatedTypes(program);
  stringifyPlatformVersion(program);
  lowerImageAssets(program);
  forwardResponderEventTypes(program);
  narrowLayoutReads(program);
  narrowOpaqueColorGuards(program);
}
