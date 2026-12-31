import type { TSType } from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';

const SOLID_JSX_MODULE = '@symbiote-native/solid/jsx-runtime';

// Host wrappers take a deferred descriptor (or an already drawn element) on `refreshControl`
export const solidRefreshPropType = (): TSType =>
  t.tsUnionType([
    t.tsTypeLiteral([
      t.tsPropertySignature(
        t.identifier('props'),
        t.tsTypeAnnotation(t.tsObjectKeyword()),
      ),
    ]),
    t.tsImportType(
      t.stringLiteral(SOLID_JSX_MODULE),
      t.tsQualifiedName(t.identifier('JSX'), t.identifier('Element')),
    ),
  ]);
