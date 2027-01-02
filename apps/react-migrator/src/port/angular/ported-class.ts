// The class a component becomes: its decorator, its inputs, and the Angular names it takes
import type { NodePath } from '@babel/traverse';
import type {
  ClassDeclaration,
  Function as BabelFunction,
  TSTypeAliasDeclaration,
} from '@babel/types';
import { babelTypes as t } from '../../source-graph.ts';
import type { IHandle } from '../vue-sfc/imperative-handle.ts';
import { TYPE_ONLY } from '../vue-sfc/sfc-imports.ts';
import {
  NATIVE_PROPS,
  PROJECTED_OUTLET,
  PROJECTED_TEMPLATE,
  ROOT_KEY,
  contentApis,
  contentClassLines,
  contentMarkup,
  drawnIn,
  hasSharedProjection,
  propsBinding,
  templateMemberName,
  usesChosen,
  usesHostElements,
  usesHostProps,
  usesLocalComponent,
  usesValues,
} from './content.ts';
import type { IRoot } from './content.ts';
import { handleMethodLines } from './handle.ts';
import { parsedClass } from './parsed-class.ts';
import type { IPropMember } from './prop-names.ts';
import { ANGULAR_API } from './reactivity.ts';
import type { IAngularApi } from './reactivity.ts';
import type { IRegistryLines } from './registry.ts';
import { baseOf } from './setup.ts';

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;

// A host primitive such as `<view>` is a directive of the adapter, which the class imports
const hasHostElements = ({ view, content }: IRoot): boolean =>
  view?.isHost === true || usesHostElements(content);

// A view the template names by tag is written with the directive that sets its props
const hostPropsOf = ({ view, content }: IRoot): IAngularApi[] => {
  const isHostView = view !== null && !view.isComponent && view.chosen === null;
  return isHostView || usesHostProps(content) ? [ANGULAR_API.hostProps] : [];
};

// A view picked at run time and a name in the children are drawn by outlets the class imports
function outletOf({ view, content }: IRoot): IAngularApi[] {
  const isChosen = view?.chosen != null || usesChosen(content);
  const values = usesValues(content)
    ? [ANGULAR_API.descriptorOutlet, ANGULAR_API.templateOutlet]
    : [];
  const local = usesLocalComponent(content)
    ? [ANGULAR_API.componentOutlet]
    : [];
  return [
    ...new Set([
      ...(isChosen ? [ANGULAR_API.descriptorOutlet] : []),
      ...values,
      ...(hasSharedProjection(content) ? [ANGULAR_API.templateOutlet] : []),
      ...local,
    ]),
  ];
}

export type IClassParts = {
  name: string;
  selectors?: readonly string[];
  root: IRoot | null;
  handle: IHandle | null;
  propsType: string;
  inputs: IPropMember[];
  registry: IRegistryLines;
  setupTypeArgs?: readonly string[];
};

const NO_CONTENT = { imports: [], decorator: [], members: [] };

// Kept apart from the class so its branches (a fragment, a ref, a child class) stay in one place
function rootMarkup(
  { view, content }: IRoot,
  requiredInputs: readonly string[] = [],
  contentMember = 'content',
): string {
  const shared = hasSharedProjection(content);
  const inner = shared
    ? contentMarkup(content, requiredInputs, PROJECTED_OUTLET, contentMember)
    : contentMarkup(content, requiredInputs, undefined, contentMember);
  const template = shared ? PROJECTED_TEMPLATE : '';
  if (view === null) return `${template}${inner}`;
  const reference = view.ref === null ? '' : `#${ROOT_KEY} `;
  const { openingElement } = view.element;
  const hasSpread = openingElement.attributes.some(
    attr => attr.type === 'JSXSpreadAttribute',
  );
  const binding = propsBinding(
    view,
    `scope.${NATIVE_PROPS}()`,
    hasSpread ? requiredInputs : [],
  );
  return `${template}<${view.viewName} ${reference}${binding}>${inner}</${view.viewName}>`;
}

// What the decorator imports: the adapter's directives the template writes, and the child class
function classImports(root: IRoot, drawn: string[]): string[] {
  const elements = hasHostElements(root) ? [ANGULAR_API.elements] : [];
  const child = root.view?.isComponent ? [root.view.viewName] : [];
  return [
    ...new Set([
      ...hostPropsOf(root),
      ...outletOf(root),
      ...elements,
      ...child,
      ...drawn,
    ]),
  ];
}

// Distributes across union props so disjoint keys typecheck without widening shared ones
export function inputPropHelper(name: string): TSTypeAliasDeclaration {
  const propsRef = () => t.tsTypeReference(t.identifier('TProps'));
  const keyRef = () => t.tsTypeReference(t.identifier('TKey'));
  const keyofProps = t.tsTypeOperator(propsRef(), 'keyof');
  const indexed = t.tsIndexedAccessType(propsRef(), keyRef());
  const branch = t.tsConditionalType(
    keyRef(),
    keyofProps,
    indexed,
    t.tsNeverKeyword(),
  );
  const body = t.tsConditionalType(
    propsRef(),
    t.tsUnknownKeyword(),
    branch,
    t.tsNeverKeyword(),
  );
  const keyParam = t.tsTypeParameter(
    t.tsTypeReference(t.identifier('PropertyKey')),
    undefined,
    'TKey',
  );
  const params = t.tsTypeParameterDeclaration([
    t.tsTypeParameter(undefined, undefined, 'TProps'),
    keyParam,
  ]);
  return t.tsTypeAliasDeclaration(t.identifier(`${name}Input`), params, body);
}

// Include runtime export aliases so external `<Alias />` tags match the component selector
export function exportedSelectorsOf(
  fn: NodePath<BabelFunction>,
  localName: string,
): string[] {
  const program = fn.scope.getProgramParent().path;
  if (!program.isProgram()) return [localName];
  const selectors = new Set<string>([localName]);
  const specifiers = program.node.body.flatMap(stmt =>
    t.isExportNamedDeclaration(stmt) &&
    stmt.exportKind !== TYPE_ONLY &&
    !stmt.source
      ? stmt.specifiers.filter(t.isExportSpecifier)
      : [],
  );
  for (const spec of specifiers) {
    if (spec.exportKind === TYPE_ONLY || spec.local.name !== localName)
      continue;
    if (t.isIdentifier(spec.exported)) selectors.add(spec.exported.name);
  }
  return [...selectors];
}

function classSelector(
  name: string,
  selectors: readonly string[] | undefined,
  root: IRoot | null,
): string {
  const ownNative =
    root?.view &&
    !root.view.isHost &&
    !root.view.isComponent &&
    root.view.chosen === null
      ? [root.view.viewName]
      : [];
  const innerNative = root
    ? drawnIn(root.content, part =>
        !part.isHost &&
        !part.isComponent &&
        !part.isDynamic &&
        part.chosen === null
          ? [part.viewName]
          : [],
      )
    : [];
  const nativeTags = new Set(
    [...ownNative, ...innerNative].map(tag => tag.toLowerCase()),
  );
  const rawSelectors = selectors?.length ? selectors : [name];
  return rawSelectors
    .map(sel =>
      nativeTags.has(sel.toLowerCase())
        ? `${sel}:not([symbioteHostProps])`
        : sel,
    )
    .join(', ');
}

export function portedClass({
  name,
  selectors,
  root,
  handle,
  propsType,
  inputs,
  registry,
  setupTypeArgs = [],
}: IClassParts): ClassDeclaration {
  const requiredInputs = inputs
    .filter(({ isRequired }) => isRequired)
    .map(({ name: input }) => input);
  const contentMember = templateMemberName(
    inputs.map(({ name: input }) => input),
  );
  const view = root ? rootMarkup(root, requiredInputs, contentMember) : '';
  const extra = root
    ? contentClassLines(name, root, contentMember)
    : NO_CONTENT;
  const imports = root ? classImports(root, extra.imports) : [];
  const selector = classSelector(name, selectors, root);
  const setupRef =
    setupTypeArgs.length > 0
      ? `setup${name}<${setupTypeArgs.join(', ')}>`
      : `setup${name}`;
  return parsedClass([
    '@Component({',
    `  selector: '${selector}',`,
    '  standalone: true,',
    `  imports: [${imports.join(', ')}],`,
    '  schemas: [NO_ERRORS_SCHEMA],',
    ...extra.decorator,
    ...registry.decorator,
    `  template: '${view}',`,
    '})',
    `class ${name} extends ${baseOf(root)}<${propsType}, ReturnType<typeof ${setupRef}>> {`,
    // A view prop such as `id` is a field of the base already, which tsc lets an initializer redo
    ...inputs.map(({ name: input, isRequired }) => {
      const member = IDENTIFIER.test(input) ? input : `'${input}'`;
      const key = JSON.stringify(input);
      const options = isRequired ? '{ required: true }' : '';
      return `  @Input(${options}) ${member}?: ${name}Input<${propsType}, ${key}> = undefined;`;
    }),
    ...extra.members,
    ...registry.members,
    ...(handle ? handleMethodLines(name, handle) : []),
    `  protected readonly setup = ${setupRef};`,
    '}',
  ]);
}

// What the class takes from Angular: the decorator, its inputs, and what its view and children use
export function angularApisOf(
  root: IRoot | null,
  hasInputs: boolean,
  registry: IRegistryLines,
): IAngularApi[] {
  const decorators = hasInputs ? [ANGULAR_API.input] : [];
  const own = [
    ANGULAR_API.component,
    ...decorators,
    ANGULAR_API.noErrorsSchema,
    ...registry.apis,
  ];
  if (root === null) return own;
  const elements = hasHostElements(root) ? [ANGULAR_API.elements] : [];
  return [
    ...own,
    ...hostPropsOf(root),
    ...outletOf(root),
    ...elements,
    ...contentApis(root),
  ];
}
