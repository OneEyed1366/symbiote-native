// The component of a class that draws: Angular cannot make one at run time, so it is written out
import type { ClassDeclaration } from '@babel/types';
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
}: IKeptParts): string[] {
  if (base !== undefined) return [];
  const type =
    propsType ?? refuse('a kept class names no props type to list inputs from');
  const printed = closed(printCode(type), open);
  return inputsOf(type, { file, readFile, open }).map(({ name }) => {
    const member = IDENTIFIER.test(name) ? name : `'${name}'`;
    return `  @Input() ${member}?: (${printed})['${name}'] = undefined;`;
  });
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
  const own = [
    ANGULAR_API.component,
    ANGULAR_API.noErrorsSchema,
    ANGULAR_API.descriptorOutlet,
  ];
  for (const api of inputs.length > 0 ? [...own, ANGULAR_API.input] : own)
    apis.add(api);
  const parent = base?.component ?? PORT_RUNTIME.keptComponent;
  return parsedClass([
    '@Component({',
    `  selector: '${name}',`,
    '  standalone: true,',
    `  imports: [${ANGULAR_API.descriptorOutlet}],`,
    '  schemas: [NO_ERRORS_SCHEMA],',
    `  template: '${TEMPLATE}',`,
    '})',
    `class ${name} extends ${parent} {`,
    ...inputs,
    // The type is the base's own, so a heir may hold its element in place of its base's
    `  static ${base ? 'override ' : ''}readonly Kept: ${PORT_RUNTIME.keptComponent}['Kept'] = ${element};`,
    `  override readonly Kept = ${name}.Kept;`,
    '}',
  ]);
}
