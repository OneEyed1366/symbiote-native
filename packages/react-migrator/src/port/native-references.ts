import type { NodePath } from '@babel/traverse';
import type { Program } from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { retargetAnimatedTypes } from './animated-types.ts';
import { importedType } from './codegen.ts';
import { narrowLayoutReads } from './layout-event.ts';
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
}
