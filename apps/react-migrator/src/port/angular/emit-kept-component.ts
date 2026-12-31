// The component of a class that draws: Angular cannot make one at run time, so it is written out
import type { ClassDeclaration } from '@babel/types';
import { babelTypes as t, someNode } from '../../source-graph.ts';
import { printCode } from '../codegen.ts';
import type { IKeptParts } from '../class-components.ts';
import { refuse } from '../ledger.ts';
import { pruneUnusedImports } from '../module-imports.ts';
import { PORT_RUNTIME } from '../vue-sfc/runtime-names.ts';
import { parsedClass } from './parsed-class.ts';
import { inputsOf } from './prop-names.ts';
import { ANGULAR_API } from './reactivity.ts';
import type { IAngularApi } from './reactivity.ts';

const IDENTIFIER = /^[A-Za-z_$][\w$]*$/;
const TEMPLATE =
  '@if (node(); as drawn) { <symbiote-descriptor-outlet [node]="drawn" /> }';
const WRAP_TEMPLATE = '<ng-content />';

const FORWARDS_REF_PROP = 'forwardsRefProp';
const KEPT_STATIC = 'Kept';

function findElementClass(
  program: IKeptParts['program'],
  element: string,
): ClassDeclaration | undefined {
  for (const statement of program.node.body) {
    const declaration =
      t.isExportNamedDeclaration(statement) ||
      t.isExportDefaultDeclaration(statement)
        ? statement.declaration
        : statement;
    if (t.isClassDeclaration(declaration) && declaration.id?.name === element) {
      return declaration;
    }
  }
  return undefined;
}

// Public static fields and methods are copied onto the wrapper for siblings and consumers
function forwardedStaticLine(
  member: ClassDeclaration['body']['body'][number],
  element: string,
): string | null {
  if (!t.isClassProperty(member) && !t.isClassMethod(member)) return null;
  if (!member.static || member.computed || !t.isIdentifier(member.key))
    return null;
  if (
    member.accessibility === 'private' ||
    member.accessibility === 'protected'
  )
    return null;
  const key = member.key.name;
  if (key === KEPT_STATIC || key === FORWARDS_REF_PROP) return null;
  if (t.isClassMethod(member) && member.kind === 'set') return null;
  if (t.isClassMethod(member) && member.kind === 'get') {
    return `  static get ${key}() { return ${element}.${key}; }`;
  }
  return `  static ${key} = ${element}.${key};`;
}

function forwardedStaticLines(
  elementClass: ClassDeclaration | undefined,
  element: string,
): string[] {
  if (elementClass === undefined) return [];
  const lines: string[] = [];
  for (const member of elementClass.body.body) {
    const line = forwardedStaticLine(member, element);
    if (line !== null) lines.push(line);
  }
  return lines;
}

// A type parameter of the class is no type of the component, which is no generic one
const closed = (printed: string, open: string[]): string =>
  open.reduce(
    (text, name) => text.replace(new RegExp(`\\b${name}\\b`, 'g'), 'unknown'),
    printed,
  );

// A class over a base that draws has the inputs of that base's component, so it lists none
function inputLines({
  propsType,
  base,
  open,
  file,
  readFile,
  program,
  element,
}: IKeptParts): string[] {
  if (base !== undefined) return [];
  const own = findElementClass(program, element);
  const parent = own?.superClass;
  const ancestor = t.isIdentifier(parent)
    ? findElementClass(program, parent.name)
    : undefined;
  const inherited = ancestor?.superTypeParameters?.params.find(each =>
    t.isTSType(each),
  );
  const type =
    propsType ??
    inherited ??
    refuse('a kept class names no props type to list inputs from');
  const printed = closed(printCode(type), open);
  return inputsOf(type, { file, readFile, open }).map(({ name }) => {
    const member = IDENTIFIER.test(name) ? name : `'${name}'`;
    return `  @Input() ${member}?: (${printed})['${name}'] = undefined;`;
  });
}

function keptComponentOptions(
  parts: IKeptParts,
  elementClass: ClassDeclaration | undefined,
  inputs: string[],
): {
  allInputs: string[];
  requiredApis: IAngularApi[];
  imports: string;
  template: string;
  mode: string[];
} {
  const projectedWrap =
    elementClass?.body.body.some(
      member =>
        t.isClassProperty(member) &&
        member.static &&
        t.isIdentifier(member.key, { name: FORWARDS_REF_PROP }) &&
        t.isBooleanLiteral(member.value, { value: true }),
    ) ?? false;
  const printed =
    projectedWrap && parts.propsType != null
      ? closed(printCode(parts.propsType), parts.open)
      : null;
  const refInput =
    printed !== null && !inputs.some(line => /\bref\?:/.test(line))
      ? [`  @Input() ref?: (${printed})['ref'] = undefined;`]
      : [];
  const allInputs = [...refInput, ...inputs];
  const own = projectedWrap
    ? [ANGULAR_API.component, ANGULAR_API.noErrorsSchema]
    : [
        ANGULAR_API.component,
        ANGULAR_API.noErrorsSchema,
        ANGULAR_API.descriptorOutlet,
      ];
  return {
    allInputs,
    requiredApis: allInputs.length > 0 ? [...own, ANGULAR_API.input] : own,
    imports: projectedWrap ? '[]' : `[${ANGULAR_API.descriptorOutlet}]`,
    template: projectedWrap ? WRAP_TEMPLATE : TEMPLATE,
    mode: projectedWrap
      ? ['  protected override readonly isProjectedWrap = true;']
      : [],
  };
}

function keptContexts(element: ClassDeclaration | undefined): string[] {
  if (!element) return [];
  const contexts = new Set<string>();
  someNode(element, node => {
    if (t.isMemberExpression(node) && node.extra?.keptProvider === true) {
      contexts.add(printCode(node.object));
    }
    return false;
  });
  return [...contexts];
}
export function portKeptComponent(
  parts: IKeptParts,
  apis: Set<IAngularApi>,
): ClassDeclaration {
  const { name, element, base } = parts;
  // The decorator names `Component`, which would keep a React import of that name alive. A heir
  // names its base's component only in the class written below, so its import is not yet read
  if (base === undefined) pruneUnusedImports(parts.program);
  const inputs = inputLines(parts);
  const elementClass = findElementClass(parts.program, element);
  const { allInputs, requiredApis, imports, template, mode } =
    keptComponentOptions(parts, elementClass, inputs);
  const contexts = keptContexts(elementClass);
  if (contexts.length > 0) {
    apis.add(ANGULAR_API.inject);
    mode.push('  protected override readonly hasProjectedSlot = true;');
    mode.push(
      `  protected override readonly contextSlots = inject(${contexts[0]}.keptContexts, { self: true, optional: true });`,
    );
  }
  const contextProviders = contexts
    .map(context => `${context}.keptProvider()`)
    .join(', ');
  const providers =
    contexts.length === 0
      ? []
      : [`  providers: [${contexts[0]}.keptMapProvider, ${contextProviders}],`];
  for (const api of requiredApis) apis.add(api);
  const parent = base?.component ?? PORT_RUNTIME.keptComponent;
  return parsedClass([
    '@Component({',
    `  selector: '${name}',`,
    '  standalone: true,',
    `  imports: ${imports},`,
    '  schemas: [NO_ERRORS_SCHEMA],',
    ...providers,
    `  template: '${template}${contexts.length > 0 ? '<ng-content />' : ''}',`,
    '})',
    `class ${name} extends ${parent} {`,
    ...mode,
    ...allInputs,
    // The type is the base's own, so a heir may hold its element in place of its base's
    `  static ${base ? 'override ' : ''}readonly Kept: ${PORT_RUNTIME.keptComponent}['Kept'] = ${element};`,
    ...forwardedStaticLines(elementClass, element),
    `  override readonly Kept = ${name}.Kept;`,
    '}',
  ]);
}
