// Names upstream keeps in a file beside its entry, which a hand test takes from our one entry
import type {
  ImportDeclaration,
  Node,
  ObjectPattern,
  StringLiteral,
} from '@babel/types';
import { TYPE_ONLY } from '../port/vue-sfc/sfc-imports.ts';
import { babelTypes as t } from '../source-graph.ts';
import type { IDerivePlan, IDeriveWalk } from './derive-walk.ts';
import type { IEdit } from './edit-text.ts';
import { rangeOf, textOf } from './edit-text.ts';
import { spelledSpecifier } from './import-names.ts';

// The name a value specifier imports, when upstream keeps it outside the entry
function strayName(
  node: ImportDeclaration,
  each: ImportDeclaration['specifiers'][number],
  plan: IDerivePlan,
): string | undefined {
  if (!t.isImportSpecifier(each) || !t.isIdentifier(each.imported))
    return undefined;
  const isType = node.importKind === TYPE_ONLY || each.importKind === TYPE_ONLY;
  const { name } = each.imported;
  return !isType && plan.strayHomes?.[name] !== undefined ? name : undefined;
}

// Such names are imported from their own file, the others of the import stay on the entry
export function moveStrays(
  walk: IDeriveWalk,
  node: ImportDeclaration,
): IEdit[] | undefined {
  const { code, plan } = walk;
  const { strayHomes = {} } = plan;
  const strays = node.specifiers.filter(each => strayName(node, each, plan));
  if (strays.length === 0) return undefined;
  const listed = node.specifiers
    .filter(each => !strays.includes(each))
    .map(each => {
      const spelled = spelledSpecifier(each, plan);
      return spelled === each.local.name ? textOf(code, each) : spelled;
    });
  const added = strays.map(each => {
    const name = strayName(node, each, plan) ?? '';
    const local = each.local.name;
    const as = local === name ? '' : ` as ${local}`;
    return `\nimport { ${name}${as} } from '${strayHomes[name]}';`;
  });
  const { start, end } = rangeOf(node);
  // An import with nothing left would still load the entry, so the whole of it goes
  if (listed.length === 0)
    return [{ start, end, text: added.join('').trimStart() }];
  return [
    {
      start: rangeOf(node.specifiers[0]).start,
      end: rangeOf(node.specifiers[node.specifiers.length - 1]).end,
      text: listed.join(', '),
    },
    { start: end, end, text: added.join('') },
  ];
}

// A load whose every name upstream keeps in one file beside the entry takes that file instead
export function strayLoadEdit(
  walk: IDeriveWalk,
  specifier: StringLiteral,
  names: string[],
): void {
  const { strayHomes = {}, unitFile } = walk.plan;
  const homes = new Set(names.map(name => strayHomes[name]));
  const [home] = homes;
  if (homes.size !== 1 || home === undefined) return;
  const { start } = rangeOf(specifier);
  const toEntry = walk.found.imports.find(
    each => each.start === start && each.text === `'${unitFile}'`,
  );
  if (toEntry) toEntry.text = `'${home}'`;
}

// Names the entry lacks load from the file upstream keeps them in, the others stay on the entry
export function splitStrayLoad(
  walk: IDeriveWalk,
  declaration: Node | null | undefined,
  pattern: ObjectPattern,
): void {
  const { strayHomes = {} } = walk.plan;
  if (!t.isVariableDeclaration(declaration)) return;
  const homeOf = (each: ObjectPattern['properties'][number]) =>
    t.isObjectProperty(each) && t.isIdentifier(each.key)
      ? strayHomes[each.key.name]
      : undefined;
  const strays = pattern.properties.filter(each => homeOf(each) !== undefined);
  const kept = pattern.properties.filter(each => homeOf(each) === undefined);
  if (strays.length === 0 || kept.length === 0) return;
  const { code, found } = walk;
  const [first] = pattern.properties;
  const last = pattern.properties[pattern.properties.length - 1];
  const keptText = kept.map(each => textOf(code, each)).join(', ');
  found.others.push({
    start: rangeOf(first).start,
    end: rangeOf(last).end,
    text: keptText,
  });
  const homes = [...new Set(strays.map(homeOf))];
  const added = homes.map(home => {
    const names = strays.filter(each => homeOf(each) === home);
    const listed = names.map(each => textOf(code, each)).join(', ');
    return `\n${declaration.kind} { ${listed} } = await import('${home}');`;
  });
  const { end } = rangeOf(declaration);
  found.others.push({ start: end, end, text: added.join('') });
}
