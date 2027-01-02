// Overrides RN `underlayColor` with mapped `IColorValue` so `OpaqueColorValue` aligns
import type { NodePath } from '@babel/traverse';
import type { ImportDeclaration, Program } from '@babel/types';
import { babelTypes as t, importedNameOf } from '../../source-graph.ts';
import { REACT_NATIVE_MODULE } from '../vue-sfc/sfc-imports.ts';

const ANGULAR_ADAPTER = '@symbiote-native/angular';
const RN_TOUCHABLE_HIGHLIGHT_PROPS = 'TouchableHighlightProps';
const ADAPTER_COLOR_VALUE = 'IColorValue';
const UNDERLAY_COLOR = 'underlayColor';

function findNamedTypeImport(
  body: Program['body'],
  source: string,
  imported: string,
): {
  declaration: ImportDeclaration;
  local: string;
  specifierIndex: number;
} | null {
  for (const stmt of body) {
    if (!t.isImportDeclaration(stmt) || stmt.source.value !== source) continue;
    const idx = stmt.specifiers.findIndex(
      spec => t.isImportSpecifier(spec) && importedNameOf(spec) === imported,
    );
    if (idx === -1) continue;
    const spec = stmt.specifiers[idx];
    if (!t.isImportSpecifier(spec)) continue;
    return { declaration: stmt, local: spec.local.name, specifierIndex: idx };
  }
  return null;
}

export function alignTouchableHighlightColor(program: NodePath<Program>): void {
  const { body } = program.node;
  const rnImport = findNamedTypeImport(
    body,
    REACT_NATIVE_MODULE,
    RN_TOUCHABLE_HIGHLIGHT_PROPS,
  );
  if (!rnImport) return;
  const colorImport = findNamedTypeImport(
    body,
    ANGULAR_ADAPTER,
    ADAPTER_COLOR_VALUE,
  );
  if (!colorImport) return;

  const spec = rnImport.declaration.specifiers[rnImport.specifierIndex];
  if (!t.isImportSpecifier(spec)) return;
  const local = rnImport.local;
  const rawName = program.scope.generateUid(local);
  spec.local = t.identifier(rawName);

  const underlayField = t.tsPropertySignature(
    t.identifier(UNDERLAY_COLOR),
    t.tsTypeAnnotation(t.tsTypeReference(t.identifier(colorImport.local))),
  );
  underlayField.optional = true;

  const alias = t.tsTypeAliasDeclaration(
    t.identifier(local),
    null,
    t.tsIntersectionType([
      t.tsTypeReference(
        t.identifier('Omit'),
        t.tsTypeParameterInstantiation([
          t.tsTypeReference(t.identifier(rawName)),
          t.tsLiteralType(t.stringLiteral(UNDERLAY_COLOR)),
        ]),
      ),
      t.tsTypeLiteral([underlayField]),
    ]),
  );

  const insertAfter = Math.max(
    body.indexOf(rnImport.declaration),
    body.indexOf(colorImport.declaration),
  );
  body.splice(insertAfter + 1, 0, alias);
}
