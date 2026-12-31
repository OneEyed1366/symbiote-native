// Binds a namespace member tag (`animatable.View`) to a local name a kept render can draw
import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  JSXClosingElement,
  JSXMemberExpression,
  JSXOpeningElement,
  Program,
  Statement,
} from '@babel/types';
import { babelTypes as t } from '../source-graph.ts';
import { lowerCreateElementCalls } from './lower-create-element.ts';
import { NAMESPACE, type IReactBindings } from './react-shapes.ts';

const PROVIDER_PROP = 'Provider';
const FRAGMENT_PROP = 'Fragment';

type IAlias = { local: string; object: string; property: string };

function memberTagKey(
  node: JSXMemberExpression,
  react: IReactBindings,
): string | null {
  if (!t.isJSXIdentifier(node.object) || !t.isJSXIdentifier(node.property))
    return null;
  if (node.property.name === PROVIDER_PROP) return null;
  if (
    react.get(node.object.name) === NAMESPACE &&
    node.property.name === FRAGMENT_PROP
  )
    return null;
  return `${node.object.name}.${node.property.name}`;
}

function renameMemberTag(
  path: NodePath<JSXOpeningElement | JSXClosingElement>,
  program: NodePath<Program>,
  react: IReactBindings,
  byKey: Map<string, IAlias>,
): void {
  const { name } = path.node;
  if (!t.isJSXMemberExpression(name)) return;
  const key = memberTagKey(name, react);
  if (key === null) return;
  let alias = byKey.get(key);
  if (!alias) {
    const [object, property] = key.split('.');
    if (!object || !property || !program.scope.getBinding(object)) return;
    const local = program.scope.generateUidIdentifierBasedOnNode(
      t.identifier(`${object}${property}`),
    ).name;
    alias = { local, object, property };
    byKey.set(key, alias);
  }
  path.node.name = t.jsxIdentifier(alias.local);
}

function collectMemberAliases(
  declaration: NodePath<ClassDeclaration>,
  program: NodePath<Program>,
  react: IReactBindings,
): IAlias[] {
  const byKey = new Map<string, IAlias>();
  declaration.traverse({
    JSXOpeningElement: path => renameMemberTag(path, program, react, byKey),
    JSXClosingElement: path => renameMemberTag(path, program, react, byKey),
  });
  return [...byKey.values()];
}

function insertAliasConstants(
  program: NodePath<Program>,
  aliases: readonly IAlias[],
): void {
  const declarations: Statement[] = [];
  for (let i = aliases.length - 1; i >= 0; i--) {
    const { local, object, property } = aliases[i];
    declarations.push(
      t.variableDeclaration('const', [
        t.variableDeclarator(
          t.identifier(local),
          t.memberExpression(t.identifier(object), t.identifier(property)),
        ),
      ]),
    );
  }
  program.unshiftContainer('body', declarations);
}

// Lowers `React.createElement` first, then gives namespace tags plain local names
export function prepareKeptTags(
  declaration: NodePath<ClassDeclaration>,
  program: NodePath<Program>,
  react: IReactBindings,
): void {
  lowerCreateElementCalls(declaration, react);
  insertAliasConstants(
    program,
    collectMemberAliases(declaration, program, react),
  );
  program.scope.crawl();
}
