// The class a component becomes: its decorator, its inputs, and the Angular names it takes
import type { ClassDeclaration } from '@babel/types';
import type { IHandle } from '../vue-sfc/imperative-handle.ts';
import {
  NATIVE_PROPS,
  ROOT_KEY,
  contentApis,
  contentClassLines,
  contentMarkup,
  propsBinding,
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
      ...local,
    ]),
  ];
}

export type IClassParts = {
  name: string;
  root: IRoot | null;
  handle: IHandle | null;
  propsType: string;
  inputs: IPropMember[];
  registry: IRegistryLines;
};

const NO_CONTENT = { imports: [], decorator: [], members: [] };

// Kept apart from the class so its branches (a fragment, a ref, a child class) stay in one place
function rootMarkup({ view, content }: IRoot): string {
  const inner = contentMarkup(content);
  if (view === null) return inner;
  const reference = view.ref === null ? '' : `#${ROOT_KEY} `;
  const binding = propsBinding(view, `scope.${NATIVE_PROPS}()`);
  return `<${view.viewName} ${reference}${binding}>${inner}</${view.viewName}>`;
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

export function portedClass({
  name,
  root,
  handle,
  propsType,
  inputs,
  registry,
}: IClassParts): ClassDeclaration {
  const view = root ? rootMarkup(root) : '';
  const extra = root ? contentClassLines(name, root) : NO_CONTENT;
  const imports = root ? classImports(root, extra.imports) : [];
  return parsedClass([
    '@Component({',
    `  selector: '${name}',`,
    '  standalone: true,',
    `  imports: [${imports.join(', ')}],`,
    '  schemas: [NO_ERRORS_SCHEMA],',
    ...extra.decorator,
    ...registry.decorator,
    `  template: '${view}',`,
    '})',
    `class ${name} extends ${baseOf(root)}<${propsType}, ReturnType<typeof setup${name}>> {`,
    // A view prop such as `id` is a field of the base already, which tsc lets an initializer redo
    ...inputs.map(({ name: input, isRequired }) => {
      const member = IDENTIFIER.test(input) ? input : `'${input}'`;
      const options = isRequired ? '{ required: true }' : '';
      return `  @Input(${options}) ${member}?: (${propsType})['${input}'] = undefined;`;
    }),
    ...extra.members,
    ...registry.members,
    ...(handle ? handleMethodLines(name, handle) : []),
    `  protected readonly setup = setup${name};`,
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
