// One source file of the package for the React adapter: upstream's code, a native view's JSX aside
import type { NodePath, Visitor } from '@babel/traverse';
import type { Identifier, JSXElement, ObjectMember, Program, SpreadElement } from '@babel/types';
import { babelTypes as t, parseFile } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import { refuse } from '../ledger.ts';
import type { IPortEntry } from '../ledger.ts';
import { pruneUnusedImports, retargetNativeImports } from '../module-imports.ts';
import { REACT_MODULE } from '../react-shapes.ts';
import { tagResolver } from '../tags.ts';
import { renameTag, tagNameOf, typeHandlers } from '../vue-tsx/component.ts';
import { bindViewNames, nativeViewsOf } from '../vue-tsx/sites.ts';
import type { IPortedFile } from '../vue-sfc/port-file.ts';
import type { IPackageState } from '../vue-sfc/sfc-imports.ts';
import { guarded, programOf } from '../vue-sfc/statements.ts';
import { TAG_KIND, attributeValue } from '../vue-sfc/template.ts';

const CREATE_ELEMENT = 'createElement';

function viewProp(attribute: JSXElement['openingElement']['attributes'][number]): ObjectMember | SpreadElement {
  if (t.isJSXSpreadAttribute(attribute)) return t.spreadElement(attribute.argument);
  if (!t.isJSXIdentifier(attribute.name)) return refuse('namespaced JSX attribute');
  const { name } = attribute.name;
  const key = t.isValidIdentifier(name) ? t.identifier(name) : t.stringLiteral(name);
  return t.objectProperty(key, attributeValue(attribute) ?? t.booleanLiteral(true));
}

// TypeScript takes no view-name string as a JSX tag, so React creates the view by that name
function toCreateElement(path: NodePath<JSXElement>, create: Identifier): void {
  const { node } = path;
  const props = t.objectExpression(node.openingElement.attributes.map(viewProp));
  const view = t.identifier(tagNameOf(node));
  const children = t.react
    .buildChildren(node)
    .map((child) => (t.isJSXSpreadChild(child) ? t.spreadElement(child.expression) : child));
  const call = t.callExpression(t.cloneNode(create), [view, props, ...children]);
  const isJsxChild = path.parentPath.isJSXElement() || path.parentPath.isJSXFragment();
  path.replaceWith(isJsxChild ? t.jsxExpressionContainer(call) : call);
}

type IJsxModule = { file: string; program: NodePath<Program>; state: IPackageState; outPath: string };

// Primitives become host tags and native views calls by name. A statement no rule covers is
// left out, and the returned ledger says why
function rewriteViews(module: IJsxModule): IPortEntry[] {
  const { file, program, state, outPath } = module;
  const nativeLocals = new Set<string>();
  const tagOf = tagResolver(module, nativeLocals, new Set());
  const viewOf = nativeViewsOf(module, state);
  const create = program.scope.hasBinding(CREATE_ELEMENT)
    ? program.scope.generateUidIdentifier(CREATE_ELEMENT)
    : t.identifier(CREATE_ELEMENT);
  const views: Visitor = {
    JSXElement: {
      exit(path) {
        const { name } = path.node.openingElement;
        // `<Context.Provider>` and any other member tag is React's own business
        if (!t.isJSXIdentifier(name)) return;
        const tag = tagOf(name);
        if (tag.kind === TAG_KIND.component) renameTag(path.node, tag.name);
        if (tag.kind !== TAG_KIND.native) return;
        const propsAlias = viewOf(name.name)?.propsAlias;
        if (propsAlias) typeHandlers(path.node, propsAlias);
        toCreateElement(path, create);
      },
    },
  };
  const ledger: Parameters<typeof guarded>[0] = { file, components: [], entries: [] };
  for (const statement of program.get('body')) {
    guarded(ledger, statement, () => {
      statement.traverse(views);
      return [];
    });
  }
  if (nativeLocals.size === 0) return ledger.entries;
  bindViewNames(program, nativeLocals, { viewOf, state, outPath, isHeld: true });
  const specifier = t.importSpecifier(create, t.identifier(CREATE_ELEMENT));
  program.unshiftContainer('body', t.importDeclaration([specifier], t.stringLiteral(REACT_MODULE)));
  return ledger.entries;
}

export function portReactFile(file: string, state: IPackageState): IPortedFile {
  const ast = parseFile(file);
  const program = programOf(ast);
  const outPath = state.outPathOf(file);
  const entries = rewriteViews({ file, program, state, outPath });
  pruneUnusedImports(program);
  retargetNativeImports(program, state);
  return {
    outPath,
    moduleCode: `${printCode(ast)}\n`,
    sfcs: [],
    exports: { values: [], types: [], components: [] },
    entries,
    runtime: new Set(),
  };
}
