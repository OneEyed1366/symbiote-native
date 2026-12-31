import type { NodePath } from '@babel/traverse';
import type { Program } from '@babel/types';
import { babelTypes as t, importedNameOf } from '../../source-graph.ts';
import { optionalPropType } from '../codegen.ts';
import { insertProjectedProps, isCodegenModule } from '../native-prop-types.ts';
import { isTypeSpecifier } from '../type-imports.ts';

const ADAPTER_TWF_PROPS = 'ITouchableWithoutFeedbackProps';
const ADAPTER_VIEW_PROPS = 'IViewProps';
// RN `TouchableWithoutFeedbackProps` declares `onLayout` and `style`
const MISSING_TWF_KEYS = [
  'onLayout',
  'style',
] as const satisfies readonly (keyof import('@symbiote-native/react').IViewProps)[];

export function projectTouchableWithoutFeedbackProps(
  program: NodePath<Program>,
  adapterModule: string,
): void {
  if (isCodegenModule(program.node)) return;
  for (const statement of program.get('body')) {
    if (
      !statement.isImportDeclaration() ||
      statement.node.source.value !== adapterModule
    )
      continue;
    for (const specifier of statement.node.specifiers) {
      if (
        !isTypeSpecifier(statement.node, specifier) ||
        importedNameOf(specifier) !== ADAPTER_TWF_PROPS
      )
        continue;
      const local = specifier.local;
      specifier.local = statement.scope.generateUidIdentifier(local.name);
      const viewProps = t.tsImportType(
        t.stringLiteral(adapterModule),
        t.identifier(ADAPTER_VIEW_PROPS),
      );
      const extras = MISSING_TWF_KEYS.map(key =>
        optionalPropType(
          key,
          t.tsIndexedAccessType(
            t.cloneNode(viewProps),
            t.tsLiteralType(t.stringLiteral(key)),
          ),
        ),
      );
      const alias = t.tsTypeAliasDeclaration(
        local,
        null,
        t.tsIntersectionType([
          t.tsTypeReference(t.cloneNode(specifier.local)),
          ...extras,
        ]),
      );
      insertProjectedProps(statement, specifier.local.name, [alias]);
    }
  }
}
